import { getSupabaseClient } from "../_shared/supabase-client.ts";
import { apiFootballFetch, type ApiFixture } from "../_shared/api-football-client.ts";
import { SUPPORTED_LEAGUES, CURRENT_SEASON, FIXTURE_CACHE_TTL_HOURS } from "../_shared/constants.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { league_id } = await req.json().catch(() => ({ league_id: null }));
    const supabase = getSupabaseClient();

    const leaguesToFetch = league_id
      ? SUPPORTED_LEAGUES.filter((l) => l.id === league_id)
      : SUPPORTED_LEAGUES;

    if (league_id && leaguesToFetch.length === 0) {
      return new Response(
        JSON.stringify({ error: `Unsupported league_id: ${league_id}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let totalUpserted = 0;

    for (const league of leaguesToFetch) {
      const { data: cached } = await supabase
        .from("fixtures_cache")
        .select("fetched_at")
        .eq("league_id", league.id)
        .order("fetched_at", { ascending: false })
        .limit(1);

      if (cached && cached.length > 0) {
        const fetchedAt = new Date(cached[0].fetched_at);
        const hoursAgo = (Date.now() - fetchedAt.getTime()) / (1000 * 60 * 60);
        if (hoursAgo < FIXTURE_CACHE_TTL_HOURS) {
          console.log(`[fetch-fixtures] ${league.name} cache fresh (${hoursAgo.toFixed(1)}h), skip`);
          continue;
        }
      }

      console.log(`[fetch-fixtures] Fetching ${league.name} (${league.id})`);

      const data = await apiFootballFetch<ApiFixture>("/fixtures", {
        league: league.id,
        season: CURRENT_SEASON,
        status: "NS",
        next: "20",
      });

      const rows = data.response.map((f) => ({
        id: f.fixture.id,
        league_id: f.league.id,
        league_name: f.league.name,
        league_country: f.league.country,
        league_logo: f.league.logo,
        home_team_id: f.teams.home.id,
        home_team_name: f.teams.home.name,
        home_team_logo: f.teams.home.logo,
        away_team_id: f.teams.away.id,
        away_team_name: f.teams.away.name,
        away_team_logo: f.teams.away.logo,
        kickoff_at: f.fixture.date,
        venue: f.fixture.venue.name,
        status: f.fixture.status.short,
        fetched_at: new Date().toISOString(),
      }));

      if (rows.length > 0) {
        const { error } = await supabase
          .from("fixtures_cache")
          .upsert(rows, { onConflict: "id" });

        if (error) console.error(`[fetch-fixtures] Upsert error ${league.name}:`, error);
        else {
          totalUpserted += rows.length;
          console.log(`[fetch-fixtures] Upserted ${rows.length} for ${league.name}`);
        }
      }
    }

    return new Response(
      JSON.stringify({ success: true, upserted: totalUpserted }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[fetch-fixtures] Error:", err);
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
