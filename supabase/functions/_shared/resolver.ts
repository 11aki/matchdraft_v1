import type { ApiFixture, ApiTeamStatistics, ApiEvent } from "./api-football-client.ts";
import type { PredictionKey } from "./constants.ts";

export interface MatchData {
  homeGoals: number | null;
  awayGoals: number | null;
  homeCorners: number | null;
  awayCorners: number | null;
  homeYellowCards: number | null;
  awayYellowCards: number | null;
  homeRedCards: number | null;
  awayRedCards: number | null;
  homeShots: number | null;
  awayShots: number | null;
  homeFouls: number | null;
  awayFouls: number | null;
  homeOffsides: number | null;
  awayOffsides: number | null;
  penaltyAwarded: boolean;
}

function extractStat(teamStats: ApiTeamStatistics | undefined, statType: string): number | null {
  if (!teamStats?.statistics) return null;
  const stat = teamStats.statistics.find(s => s.type === statType);
  if (!stat || stat.value === null || stat.value === undefined) return null;
  const num = typeof stat.value === "number" ? stat.value : parseInt(String(stat.value), 10);
  return isNaN(num) ? null : num;
}

export function buildMatchData(
  fixture: ApiFixture,
  statistics: ApiTeamStatistics[],
  events: ApiEvent[]
): MatchData {
  const homeTeamId = fixture.teams.home.id;
  const homeStats = statistics.find(s => s.team.id === homeTeamId);
  const awayStats = statistics.find(s => s.team.id !== homeTeamId);

  return {
    homeGoals: fixture.goals.home,
    awayGoals: fixture.goals.away,
    homeCorners: extractStat(homeStats, "Corner Kicks"),
    awayCorners: extractStat(awayStats, "Corner Kicks"),
    homeYellowCards: extractStat(homeStats, "Yellow Cards"),
    awayYellowCards: extractStat(awayStats, "Yellow Cards"),
    homeRedCards: extractStat(homeStats, "Red Cards"),
    awayRedCards: extractStat(awayStats, "Red Cards"),
    homeShots: extractStat(homeStats, "Total Shots"),
    awayShots: extractStat(awayStats, "Total Shots"),
    homeFouls: extractStat(homeStats, "Fouls"),
    awayFouls: extractStat(awayStats, "Fouls"),
    homeOffsides: extractStat(homeStats, "Offsides"),
    awayOffsides: extractStat(awayStats, "Offsides"),
    penaltyAwarded: events.some(e => e.detail?.toLowerCase().includes("penalty")),
  };
}

function safeAdd(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return a + b;
}

const resolvers: Record<PredictionKey, (data: MatchData) => boolean | null> = {
  goals_over_0_5: d => { const t = safeAdd(d.homeGoals, d.awayGoals); return t !== null ? t >= 1 : null; },
  goals_over_1_5: d => { const t = safeAdd(d.homeGoals, d.awayGoals); return t !== null ? t >= 2 : null; },
  goals_over_2_5: d => { const t = safeAdd(d.homeGoals, d.awayGoals); return t !== null ? t >= 3 : null; },
  goals_over_3_5: d => { const t = safeAdd(d.homeGoals, d.awayGoals); return t !== null ? t >= 4 : null; },
  goals_over_4_5: d => { const t = safeAdd(d.homeGoals, d.awayGoals); return t !== null ? t >= 5 : null; },
  btts_yes: d => (d.homeGoals !== null && d.awayGoals !== null) ? (d.homeGoals >= 1 && d.awayGoals >= 1) : null,
  clean_sheet_either: d => (d.homeGoals !== null && d.awayGoals !== null) ? (d.homeGoals === 0 || d.awayGoals === 0) : null,
  corners_over_8_5: d => { const t = safeAdd(d.homeCorners, d.awayCorners); return t !== null ? t >= 9 : null; },
  corners_over_10_5: d => { const t = safeAdd(d.homeCorners, d.awayCorners); return t !== null ? t >= 11 : null; },
  corners_under_8_5: d => { const t = safeAdd(d.homeCorners, d.awayCorners); return t !== null ? t < 9 : null; },
  cards_over_3_5: d => {
    const y = safeAdd(d.homeYellowCards, d.awayYellowCards);
    const r = safeAdd(d.homeRedCards, d.awayRedCards);
    if (y === null || r === null) return null;
    return y + r >= 4;
  },
  cards_over_5_5: d => {
    const y = safeAdd(d.homeYellowCards, d.awayYellowCards);
    const r = safeAdd(d.homeRedCards, d.awayRedCards);
    if (y === null || r === null) return null;
    return y + r >= 6;
  },
  red_card_shown: d => { const t = safeAdd(d.homeRedCards, d.awayRedCards); return t !== null ? t >= 1 : null; },
  penalty_awarded: d => d.penaltyAwarded,
  home_win: d => (d.homeGoals !== null && d.awayGoals !== null) ? d.homeGoals > d.awayGoals : null,
  away_win: d => (d.homeGoals !== null && d.awayGoals !== null) ? d.awayGoals > d.homeGoals : null,
  draw: d => (d.homeGoals !== null && d.awayGoals !== null) ? d.homeGoals === d.awayGoals : null,
  shots_over_22_5: d => { const t = safeAdd(d.homeShots, d.awayShots); return t !== null ? t >= 23 : null; },
  fouls_over_21_5: d => { const t = safeAdd(d.homeFouls, d.awayFouls); return t !== null ? t >= 22 : null; },
  offsides_over_3_5: d => { const t = safeAdd(d.homeOffsides, d.awayOffsides); return t !== null ? t >= 4 : null; },
};

export function resolvePrediction(key: PredictionKey, data: MatchData): "correct" | "incorrect" {
  const resolver = resolvers[key];
  if (!resolver) return "incorrect";
  const raw = resolver(data);
  return raw === true ? "correct" : "incorrect";
}
