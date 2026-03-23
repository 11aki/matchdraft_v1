export interface LeagueConfig {
  id: number;
  name: string;
  country: string;
}

export const SUPPORTED_LEAGUES: LeagueConfig[] = [
  { id: 39, name: "Premier League", country: "England" },
  { id: 140, name: "La Liga", country: "Spain" },
  { id: 78, name: "Bundesliga", country: "Germany" },
  { id: 135, name: "Serie A", country: "Italy" },
  { id: 61, name: "Ligue 1", country: "France" },
  { id: 2, name: "Champions League", country: "Europe" },
  { id: 3, name: "Europa League", country: "Europe" },
  { id: 45, name: "FA Cup", country: "England" },
  { id: 48, name: "EFL Cup", country: "England" },
];

export const CURRENT_SEASON = 2025;
export const FIXTURE_CACHE_TTL_HOURS = 6;
export const FINISHED_STATUSES = ["FT", "AET", "PEN"] as const;

export const PREDICTION_KEYS = [
  "goals_over_0_5", "goals_over_1_5", "goals_over_2_5", "goals_over_3_5", "goals_over_4_5",
  "btts_yes", "clean_sheet_either",
  "corners_over_8_5", "corners_over_10_5", "corners_under_8_5",
  "cards_over_3_5", "cards_over_5_5", "red_card_shown",
  "penalty_awarded",
  "home_win", "away_win", "draw",
  "shots_over_22_5", "fouls_over_21_5", "offsides_over_3_5",
] as const;

export type PredictionKey = (typeof PREDICTION_KEYS)[number];
