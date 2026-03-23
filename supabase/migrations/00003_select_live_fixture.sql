-- select_live_fixture: like select_fixture but accepts a pre-built snapshot.
-- Used when host picks a currently live match (not in fixtures_cache).
-- No kickoff time check — the match is already in progress.

CREATE OR REPLACE FUNCTION select_live_fixture(
  p_room_id    uuid,
  p_player_id  uuid,
  p_fixture_id integer,
  p_snapshot   jsonb
)
RETURNS jsonb AS $$
DECLARE
  room_row rooms%ROWTYPE;
BEGIN
  SELECT * INTO room_row FROM rooms WHERE id = p_room_id;
  IF room_row IS NULL THEN RAISE EXCEPTION 'Room not found'; END IF;
  IF room_row.state != 'match_selection' THEN RAISE EXCEPTION 'Room not in match_selection state'; END IF;
  IF p_player_id != room_row.host_player_id THEN RAISE EXCEPTION 'Only the host can pick the match'; END IF;

  UPDATE rooms SET
    fixture_id          = p_fixture_id,
    fixture_snapshot    = p_snapshot,
    state               = 'drafting',
    current_drafter     = room_row.host_player_id,
    draft_pick_number   = 0,
    draft_deadline_at   = now() + interval '30 seconds'
  WHERE id = p_room_id;

  RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION select_live_fixture(uuid, uuid, integer, jsonb) TO anon;
