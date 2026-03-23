-- ============================================================================
-- MatchDraft — Initial Schema Migration
-- Run this in the Supabase SQL Editor (or via supabase db push)
-- ============================================================================
-- Design: No Auth, No RLS. Players are ephemeral UUIDs from sessionStorage.
-- Triggers are the security layer, not policies.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABLES
-- ============================================================================

CREATE TABLE rooms (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  code            text        UNIQUE NOT NULL CHECK (char_length(code) = 6),
  state           text        NOT NULL DEFAULT 'waiting'
                              CHECK (state IN ('waiting','match_selection','drafting','match_live','results')),
  host_player_id  uuid        NOT NULL,
  host_name       text        NOT NULL CHECK (char_length(host_name) BETWEEN 1 AND 20),
  guest_player_id uuid,
  guest_name      text        CHECK (guest_name IS NULL OR char_length(guest_name) BETWEEN 1 AND 20),
  fixture_id      integer,
  fixture_snapshot jsonb,
  current_drafter uuid,
  draft_pick_number smallint  DEFAULT 0 CHECK (draft_pick_number BETWEEN 0 AND 10),
  draft_deadline_at timestamptz,
  match_stats     jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE picks (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id         uuid        NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  player_id       uuid        NOT NULL,
  prediction_key  text        NOT NULL,
  pick_number     smallint    NOT NULL CHECK (pick_number BETWEEN 0 AND 9),
  result          text        CHECK (result IS NULL OR result IN ('correct','incorrect')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE(room_id, prediction_key),
  UNIQUE(room_id, pick_number)
);

CREATE TABLE fixtures_cache (
  id              integer     PRIMARY KEY,
  league_id       integer     NOT NULL,
  league_name     text        NOT NULL,
  league_country  text        NOT NULL,
  league_logo     text,
  home_team_id    integer     NOT NULL,
  home_team_name  text        NOT NULL,
  home_team_logo  text,
  away_team_id    integer     NOT NULL,
  away_team_name  text        NOT NULL,
  away_team_logo  text,
  kickoff_at      timestamptz NOT NULL,
  venue           text,
  status          text        NOT NULL DEFAULT 'NS',
  fetched_at      timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

CREATE INDEX rooms_code_idx       ON rooms(code);
CREATE INDEX rooms_state_idx      ON rooms(state);
CREATE INDEX rooms_fixture_id_idx ON rooms(fixture_id);
CREATE INDEX fixtures_cache_kickoff_idx ON fixtures_cache(kickoff_at);
CREATE INDEX fixtures_cache_league_idx  ON fixtures_cache(league_id);
CREATE INDEX picks_room_id_idx ON picks(room_id);

-- ============================================================================
-- 3. DISABLE RLS (explicit — intentional per spec)
-- ============================================================================

ALTER TABLE rooms DISABLE ROW LEVEL SECURITY;
ALTER TABLE picks DISABLE ROW LEVEL SECURITY;
ALTER TABLE fixtures_cache DISABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 4. HELPER FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER rooms_updated_at
  BEFORE UPDATE ON rooms
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


CREATE OR REPLACE FUNCTION generate_room_code()
RETURNS text AS $$
DECLARE
  chars  text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i      integer;
BEGIN
  FOR i IN 1..6 LOOP
    result := result || substr(chars, floor(random() * length(chars) + 1)::integer, 1);
  END LOOP;
  RETURN result;
END;
$$ LANGUAGE plpgsql;


CREATE OR REPLACE FUNCTION create_room(p_host_player_id uuid, p_host_name text)
RETURNS jsonb AS $$
DECLARE
  new_code text;
  new_room rooms%ROWTYPE;
  attempts integer := 0;
BEGIN
  IF p_host_name IS NULL OR char_length(trim(p_host_name)) = 0 THEN
    RAISE EXCEPTION 'Display name cannot be empty';
  END IF;
  IF char_length(trim(p_host_name)) > 20 THEN
    RAISE EXCEPTION 'Display name too long (max 20 chars)';
  END IF;

  LOOP
    new_code := generate_room_code();
    BEGIN
      INSERT INTO rooms (code, host_player_id, host_name)
      VALUES (new_code, p_host_player_id, trim(p_host_name))
      RETURNING * INTO new_room;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      attempts := attempts + 1;
      IF attempts > 5 THEN
        RAISE EXCEPTION 'Could not generate unique room code after 5 attempts';
      END IF;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'id', new_room.id,
    'code', new_room.code,
    'state', new_room.state,
    'host_player_id', new_room.host_player_id,
    'host_name', new_room.host_name
  );
END;
$$ LANGUAGE plpgsql;


CREATE OR REPLACE FUNCTION join_room(p_code text, p_guest_player_id uuid, p_guest_name text)
RETURNS jsonb AS $$
DECLARE
  target_room rooms%ROWTYPE;
BEGIN
  IF p_guest_name IS NULL OR char_length(trim(p_guest_name)) = 0 THEN
    RAISE EXCEPTION 'Display name cannot be empty';
  END IF;
  IF char_length(trim(p_guest_name)) > 20 THEN
    RAISE EXCEPTION 'Display name too long (max 20 chars)';
  END IF;

  SELECT * INTO target_room FROM rooms WHERE code = upper(trim(p_code));
  IF target_room IS NULL THEN
    RAISE EXCEPTION 'Room not found with code: %', p_code;
  END IF;

  UPDATE rooms
  SET guest_player_id = p_guest_player_id,
      guest_name = trim(p_guest_name)
  WHERE id = target_room.id
    AND guest_player_id IS NULL
  RETURNING * INTO target_room;

  IF target_room IS NULL THEN
    RAISE EXCEPTION 'Room is already full';
  END IF;

  RETURN jsonb_build_object(
    'id', target_room.id,
    'code', target_room.code,
    'state', target_room.state,
    'host_player_id', target_room.host_player_id,
    'host_name', target_room.host_name,
    'guest_player_id', target_room.guest_player_id,
    'guest_name', target_room.guest_name
  );
END;
$$ LANGUAGE plpgsql;


CREATE OR REPLACE FUNCTION select_fixture(
  p_room_id uuid,
  p_player_id uuid,
  p_fixture_id integer
)
RETURNS jsonb AS $$
DECLARE
  room_row   rooms%ROWTYPE;
  fixture    fixtures_cache%ROWTYPE;
  snapshot   jsonb;
BEGIN
  SELECT * INTO room_row FROM rooms WHERE id = p_room_id;
  IF room_row IS NULL THEN RAISE EXCEPTION 'Room not found'; END IF;
  IF room_row.state != 'match_selection' THEN RAISE EXCEPTION 'Room not in match_selection state'; END IF;
  IF p_player_id != room_row.host_player_id THEN RAISE EXCEPTION 'Only the host can pick the match'; END IF;

  SELECT * INTO fixture FROM fixtures_cache WHERE id = p_fixture_id;
  IF fixture IS NULL THEN RAISE EXCEPTION 'Fixture not found in cache'; END IF;
  IF fixture.kickoff_at < now() + interval '15 minutes' THEN
    RAISE EXCEPTION 'Fixture kicks off too soon (need at least 15 min)';
  END IF;

  snapshot := jsonb_build_object(
    'fixture_id', fixture.id,
    'league', jsonb_build_object('id', fixture.league_id, 'name', fixture.league_name, 'country', fixture.league_country),
    'home', jsonb_build_object('id', fixture.home_team_id, 'name', fixture.home_team_name, 'logo', fixture.home_team_logo),
    'away', jsonb_build_object('id', fixture.away_team_id, 'name', fixture.away_team_name, 'logo', fixture.away_team_logo),
    'kickoff_at', fixture.kickoff_at,
    'venue', fixture.venue
  );

  UPDATE rooms SET
    fixture_id = p_fixture_id,
    fixture_snapshot = snapshot,
    state = 'drafting',
    current_drafter = room_row.host_player_id,
    draft_pick_number = 0,
    draft_deadline_at = now() + interval '30 seconds'
  WHERE id = p_room_id;

  RETURN snapshot;
END;
$$ LANGUAGE plpgsql;


CREATE OR REPLACE FUNCTION is_valid_prediction_key(key text)
RETURNS boolean AS $$
BEGIN
  RETURN key IN (
    'goals_over_0_5','goals_over_1_5','goals_over_2_5','goals_over_3_5','goals_over_4_5',
    'btts_yes','clean_sheet_either',
    'corners_over_8_5','corners_over_10_5','corners_under_8_5',
    'cards_over_3_5','cards_over_5_5','red_card_shown',
    'penalty_awarded',
    'home_win','away_win','draw',
    'shots_over_22_5','fouls_over_21_5','offsides_over_3_5'
  );
END;
$$ LANGUAGE plpgsql IMMUTABLE;


-- ============================================================================
-- 5. TRIGGERS
-- ============================================================================

CREATE OR REPLACE FUNCTION validate_guest_join()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.guest_player_id IS NULL AND NEW.guest_player_id IS NOT NULL THEN
    IF OLD.state != 'waiting' THEN
      RAISE EXCEPTION 'Room not in waiting state';
    END IF;
    IF NEW.guest_player_id = OLD.host_player_id THEN
      RAISE EXCEPTION 'Cannot join your own room';
    END IF;
    NEW.state := 'match_selection';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER rooms_validate_guest_join
  BEFORE UPDATE ON rooms
  FOR EACH ROW EXECUTE FUNCTION validate_guest_join();


CREATE OR REPLACE FUNCTION validate_pick()
RETURNS TRIGGER AS $$
DECLARE
  room rooms%ROWTYPE;
BEGIN
  SELECT * INTO room FROM rooms WHERE id = NEW.room_id FOR UPDATE;
  IF room IS NULL THEN RAISE EXCEPTION 'Room not found'; END IF;
  IF room.state != 'drafting' THEN
    RAISE EXCEPTION 'Room not in drafting state (current: %)', room.state;
  END IF;
  IF NEW.player_id != room.current_drafter THEN
    RAISE EXCEPTION 'Not your turn (expected %, got %)', room.current_drafter, NEW.player_id;
  END IF;
  IF NEW.pick_number != room.draft_pick_number THEN
    RAISE EXCEPTION 'Wrong pick number (expected %, got %)', room.draft_pick_number, NEW.pick_number;
  END IF;
  IF NOT is_valid_prediction_key(NEW.prediction_key) THEN
    RAISE EXCEPTION 'Invalid prediction key: %', NEW.prediction_key;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER picks_validate
  BEFORE INSERT ON picks
  FOR EACH ROW EXECUTE FUNCTION validate_pick();


CREATE OR REPLACE FUNCTION advance_draft()
RETURNS TRIGGER AS $$
DECLARE
  room         rooms%ROWTYPE;
  next_pick    smallint;
  next_drafter uuid;
BEGIN
  SELECT * INTO room FROM rooms WHERE id = NEW.room_id;
  next_pick := room.draft_pick_number + 1;

  IF next_pick >= 10 THEN
    UPDATE rooms SET
      draft_pick_number = next_pick,
      current_drafter = NULL,
      draft_deadline_at = NULL,
      state = 'match_live'
    WHERE id = NEW.room_id;
  ELSE
    IF next_pick % 4 IN (0, 3) THEN
      next_drafter := room.host_player_id;
    ELSE
      next_drafter := room.guest_player_id;
    END IF;

    UPDATE rooms SET
      draft_pick_number = next_pick,
      current_drafter = next_drafter,
      draft_deadline_at = now() + interval '30 seconds'
    WHERE id = NEW.room_id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER picks_advance_draft
  AFTER INSERT ON picks
  FOR EACH ROW EXECUTE FUNCTION advance_draft();


-- ============================================================================
-- 6. REALTIME
-- ============================================================================

ALTER PUBLICATION supabase_realtime ADD TABLE rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE picks;

-- ============================================================================
-- 7. GRANTS
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon;
GRANT EXECUTE ON FUNCTION create_room(uuid, text) TO anon;
GRANT EXECUTE ON FUNCTION join_room(text, uuid, text) TO anon;
GRANT EXECUTE ON FUNCTION select_fixture(uuid, uuid, integer) TO anon;
GRANT EXECUTE ON FUNCTION generate_room_code() TO anon;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
