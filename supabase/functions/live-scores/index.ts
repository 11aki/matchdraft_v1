/**
 * live-scores — real-time pick grading + live scoreboard
 *
 * Runs every 60s via cron-job.org.
 * For every room in `match_live`:
 *   1. Fetch live score + stats + incidents from SofaScore
 *   2. Grade all picks against current match data
 *   3. Push { live_score, pick_results } to rooms.match_stats (triggers realtime)
 *   4. If match finished: write picks.result + transition room → 'results'
 *
 * Replaces both the old live-scores and resolve-match functions.
 */

import { getSupabaseClient } from "../_shared/supabase-client.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SOFA = {
  headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "application/json",
    "Referer": "https://www.sofascore.com/",
  },
  base: "https://api.sofascore.com/api/v1",
};

const FINISHED = new Set(["Ended", "After extra time", "After penalties", "Cancelled", "Postponed"]);
const LIVE     = new Set(["1st half", "2nd half", "HT", "In progress", "Started", "Extra time"]);

// ─── SofaScore fetchers ───────────────────────────────────────────────────────

async function sofaGet(path: string) {
  const res = await fetch(`${SOFA.base}${path}`, { headers: SOFA.headers });
  if (!res.ok) return null;
  return res.json();
}

interface MatchData {
  homeGoals: number;
  awayGoals: number;
  homeCorners: number;
  awayCorners: number;
  homeYellow: number;
  awayYellow: number;
  homeRed: number;
  awayRed: number;
  homeShots: number;
  awayShots: number;
  homeFouls: number;
  awayFouls: number;
  homeOffsides: number;
  awayOffsides: number;
  penaltyAwarded: boolean;
}

function parseStat(groups: StatGroup[], name: string, side: "home" | "away"): number {
  for (const g of groups) {
    for (const item of g.statisticsItems ?? []) {
      if (item.name === name) {
        const raw = item[side];
        const n = parseInt(String(raw ?? "0").replace(/[^0-9]/g, ""), 10);
        return isNaN(n) ? 0 : n;
      }
    }
  }
  return 0;
}

interface StatItem { name: string; home: unknown; away: unknown }
interface StatGroup { groupName: string; statisticsItems: StatItem[] }
interface StatPeriod { period: string; groups: StatGroup[] }

async function buildMatchData(eventId: number, homeScore: number, awayScore: number): Promise<MatchData> {
  const base: MatchData = {
    homeGoals: homeScore, awayGoals: awayScore,
    homeCorners: 0, awayCorners: 0,
    homeYellow: 0, awayYellow: 0,
    homeRed: 0, awayRed: 0,
    homeShots: 0, awayShots: 0,
    homeFouls: 0, awayFouls: 0,
    homeOffsides: 0, awayOffsides: 0,
    penaltyAwarded: false,
  };

  // Statistics
  const statsData = await sofaGet(`/event/${eventId}/statistics`);
  if (statsData?.statistics) {
    // Use ALL period if available, otherwise first period
    const periods: StatPeriod[] = statsData.statistics;
    const all = periods.find((p: StatPeriod) => p.period === "ALL") ?? periods[0];
    if (all) {
      const groups = all.groups ?? [];
      base.homeCorners  = parseStat(groups, "Corner kicks", "home");
      base.awayCorners  = parseStat(groups, "Corner kicks", "away");
      base.homeYellow   = parseStat(groups, "Yellow cards", "home");
      base.awayYellow   = parseStat(groups, "Yellow cards", "away");
      base.homeShots    = parseStat(groups, "Total shots", "home");
      base.awayShots    = parseStat(groups, "Total shots", "away");
      base.homeFouls    = parseStat(groups, "Fouls", "home");
      base.awayFouls    = parseStat(groups, "Fouls", "away");
      base.homeOffsides = parseStat(groups, "Offsides", "home");
      base.awayOffsides = parseStat(groups, "Offsides", "away");
    }
  }

  // Incidents — red cards + penalties
  const incData = await sofaGet(`/event/${eventId}/incidents`);
  if (incData?.incidents) {
    for (const inc of incData.incidents) {
      if (inc.incidentType === "card") {
        const cls: string = inc.incidentClass ?? "";
        if (cls === "red" || cls === "yellowRed") {
          if (inc.isHome) base.homeRed++; else base.awayRed++;
        }
      }
      if (inc.incidentType === "goal" && inc.incidentClass === "penalty") {
        base.penaltyAwarded = true;
      }
      if (inc.incidentType === "penalty") {
        base.penaltyAwarded = true;
      }
    }
  }

  return base;
}

// ─── Prediction resolvers ─────────────────────────────────────────────────────

type Grade = "correct" | "incorrect" | "pending";

const resolvers: Record<string, (d: MatchData) => boolean | null> = {
  goals_over_0_5:    d => (d.homeGoals + d.awayGoals) >= 1,
  goals_over_1_5:    d => (d.homeGoals + d.awayGoals) >= 2,
  goals_over_2_5:    d => (d.homeGoals + d.awayGoals) >= 3,
  goals_over_3_5:    d => (d.homeGoals + d.awayGoals) >= 4,
  goals_over_4_5:    d => (d.homeGoals + d.awayGoals) >= 5,
  btts_yes:          d => d.homeGoals >= 1 && d.awayGoals >= 1,
  clean_sheet_either:d => d.homeGoals === 0 || d.awayGoals === 0,
  corners_over_8_5:  d => (d.homeCorners + d.awayCorners) >= 9,
  corners_over_10_5: d => (d.homeCorners + d.awayCorners) >= 11,
  corners_under_8_5: d => (d.homeCorners + d.awayCorners) < 9,
  cards_over_3_5:    d => (d.homeYellow + d.awayYellow + d.homeRed + d.awayRed) >= 4,
  cards_over_5_5:    d => (d.homeYellow + d.awayYellow + d.homeRed + d.awayRed) >= 6,
  red_card_shown:    d => (d.homeRed + d.awayRed) >= 1,
  penalty_awarded:   d => d.penaltyAwarded,
  home_win:          d => d.homeGoals > d.awayGoals,
  away_win:          d => d.awayGoals > d.homeGoals,
  draw:              d => d.homeGoals === d.awayGoals,
  shots_over_22_5:   d => (d.homeShots + d.awayShots) >= 23,
  fouls_over_21_5:   d => (d.homeFouls + d.awayFouls) >= 22,
  offsides_over_3_5: d => (d.homeOffsides + d.awayOffsides) >= 4,
};

function gradePick(key: string, data: MatchData, finished: boolean): Grade {
  const resolver = resolvers[key];
  if (!resolver) return "incorrect";
  const result = resolver(data);
  if (result === true) return "correct";
  // Only mark false as incorrect if match is finished (can't recover)
  // Exception: "can only get better" predictions are incorrect once impossible
  if (result === false && finished) return "incorrect";
  return result === false ? "incorrect" : "pending";
}

// ─── Main handler ─────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = getSupabaseClient();

    const { data: rooms, error: roomsErr } = await supabase
      .from("rooms")
      .select("id, fixture_id, fixture_snapshot")
      .eq("state", "match_live")
      .not("fixture_id", "is", null);

    if (roomsErr) throw roomsErr;
    if (!rooms || rooms.length === 0) {
      return new Response(
        JSON.stringify({ updated: 0, message: "No match_live rooms" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Deduplicate fixture IDs
    const fixtureMap = new Map<number, typeof rooms>();
    for (const room of rooms) {
      const id = room.fixture_id as number;
      if (!fixtureMap.has(id)) fixtureMap.set(id, []);
      fixtureMap.get(id)!.push(room);
    }

    let updated = 0;
    let resolved = 0;

    for (const [fixtureId, affectedRooms] of fixtureMap) {
      const eventData = await sofaGet(`/event/${fixtureId}`);
      if (!eventData?.event) {
        console.log(`[live-scores] Could not fetch event ${fixtureId}`);
        continue;
      }

      const event = eventData.event;
      const status: string = event.status?.description ?? "Unknown";
      const homeScore: number = event.homeScore?.current ?? 0;
      const awayScore: number = event.awayScore?.current ?? 0;
      const minute: number | null = event.time?.played ?? null;
      const isFinished = FINISHED.has(status);
      const isLive = LIVE.has(status);

      // Only fetch stats if match has kicked off
      let matchData: MatchData | null = null;
      if (isLive || isFinished) {
        matchData = await buildMatchData(fixtureId, homeScore, awayScore);
      }

      for (const room of affectedRooms) {
        const snapshot = room.fixture_snapshot as { home?: { name: string }; away?: { name: string } } | null;

        const liveScore = {
          home: homeScore,
          away: awayScore,
          minute,
          status,
          home_name: snapshot?.home?.name ?? "Home",
          away_name: snapshot?.away?.name ?? "Away",
          updated_at: new Date().toISOString(),
        };

        // Grade picks if we have match data
        let pickResults: Record<string, Grade> = {};
        if (matchData) {
          const { data: picks } = await supabase
            .from("picks")
            .select("id, prediction_key")
            .eq("room_id", room.id);

          if (picks) {
            for (const pick of picks) {
              pickResults[pick.id] = gradePick(pick.prediction_key, matchData, isFinished);
            }

            // If finished: write results to picks table + transition room
            if (isFinished) {
              for (const pick of picks) {
                const grade = pickResults[pick.id];
                if (grade !== "pending") {
                  await supabase
                    .from("picks")
                    .update({ result: grade })
                    .eq("id", pick.id);
                }
              }

              await supabase
                .from("rooms")
                .update({
                  state: "results",
                  match_stats: {
                    live_score: liveScore,
                    pick_results: pickResults,
                  },
                })
                .eq("id", room.id);

              resolved++;
              console.log(`[live-scores] Room ${room.id.slice(0, 8)} resolved (${status})`);
              continue;
            }
          }
        }

        // Still live — push score + pick grades to match_stats
        await supabase
          .from("rooms")
          .update({
            match_stats: {
              live_score: liveScore,
              pick_results: pickResults,
            },
          })
          .eq("id", room.id);

        updated++;
        const scoreStr = `${homeScore} - ${awayScore}`;
        console.log(`[live-scores] Room ${room.id.slice(0, 8)} — ${liveScore.home_name} ${scoreStr} ${liveScore.away_name} [${status}${minute ? ` ${minute}'` : ""}]`);
      }
    }

    return new Response(
      JSON.stringify({ updated, resolved, rooms: rooms.length }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[live-scores] Error:", err);
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
