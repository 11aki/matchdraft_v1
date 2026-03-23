// ============================================================
// MatchDraft — Type Definitions
// These mirror the Supabase DB schema from 00001_initial_schema.sql
// EXACTLY. Column names must match 1:1.
// ============================================================

/** Player identity — ephemeral, from sessionStorage */
export interface Player {
  id: string;            // client-generated UUID v4
  display_name: string;
}

/** Room lifecycle states — matches rooms.state CHECK constraint */
export type RoomState =
  | 'waiting'
  | 'match_selection'
  | 'drafting'
  | 'match_live'
  | 'results';

/** A game room — mirrors the `rooms` table exactly */
export interface Room {
  id: string;
  code: string;
  state: RoomState;
  host_player_id: string;
  host_name: string;
  guest_player_id: string | null;
  guest_name: string | null;
  fixture_id: number | null;
  fixture_snapshot: FixtureSnapshot | null;
  current_drafter: string | null;
  draft_pick_number: number;
  draft_deadline_at: string | null;
  match_stats: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

/** Cached fixture metadata stored in rooms.fixture_snapshot */
export interface FixtureSnapshot {
  fixture_id: number;
  league: { id: number; name: string; country: string };
  home: { id: number; name: string; logo: string | null };
  away: { id: number; name: string; logo: string | null };
  kickoff_at: string;
  venue: string | null;
}

/** Row from fixtures_cache table */
export interface CachedFixture {
  id: number;
  league_id: number;
  league_name: string;
  league_country: string;
  league_logo: string | null;
  home_team_id: number;
  home_team_name: string;
  home_team_logo: string | null;
  away_team_id: number;
  away_team_name: string;
  away_team_logo: string | null;
  kickoff_at: string;
  venue: string | null;
  status: string;
  fetched_at: string;
}

/** Row from picks table */
export interface Pick {
  id: string;
  room_id: string;
  player_id: string;
  prediction_key: string;
  pick_number: number;
  result: 'correct' | 'incorrect' | null;
  created_at: string;
}

/** A single prediction from the catalog */
export interface PredictionOption {
  key: string;
  name: string;
  category: PredictionCategory;
  icon: string;
  description: string;
}

export type PredictionCategory =
  | 'goals'
  | 'corners'
  | 'cards'
  | 'events'
  | 'result'
  | 'shots'
  | 'fouls'
  | 'offsides';

/** Final result computed from resolved picks */
export interface GameResult {
  room: Room;
  hostPicks: ResolvedPick[];
  guestPicks: ResolvedPick[];
  hostCorrect: number;
  guestCorrect: number;
  /** Winner is the player with MORE correct picks (opponent drinks more) */
  winnerId: string | null;
}

export interface ResolvedPick {
  pick: Pick;
  prediction: PredictionOption;
}

// ============================================================
// Snake Draft Helpers
// Matches Section 5.1 of the architecture spec exactly.
// pick_number % 4 in {0, 3} → Host
// pick_number % 4 in {1, 2} → Guest
// ============================================================

export function isHostTurn(pickNumber: number): boolean {
  const mod = pickNumber % 4;
  return mod === 0 || mod === 3;
}

export const TOTAL_PICKS = 10;
export const PICKS_PER_PLAYER = 5;
export const PICK_TIMER_SECONDS = 30;
