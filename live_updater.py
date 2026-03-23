"""
Live score updater for MatchDraft.
Polls Supabase for rooms in 'match_live' state, fetches live scores
from SofaScore, and pushes updates to room.match_stats every 60s.
The frontend subscribes to room realtime, so both players get updates instantly.
"""
import time
import requests
from datetime import datetime

SUPABASE_URL = "https://hlunmwfjukdotmmnbogq.supabase.co"
SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhsdW5td2ZqdWtkb3RtbW5ib2dxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQxODQxODksImV4cCI6MjA4OTc2MDE4OX0.N74GCs0rTXTx83e0VgFwiO1v84knWQnlF20PROkp_Gc"
POLL_INTERVAL = 60

SOFA_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "application/json",
    "Referer": "https://www.sofascore.com/",
}
SUPABASE_HEADERS = {
    "apikey": SUPABASE_KEY,
    "Authorization": f"Bearer {SUPABASE_KEY}",
    "Content-Type": "application/json",
}


def get_live_rooms():
    """Fetch all rooms currently in match_live state."""
    r = requests.get(
        f"{SUPABASE_URL}/rest/v1/rooms?state=eq.match_live&select=id,fixture_id,fixture_snapshot",
        headers=SUPABASE_HEADERS, timeout=10
    )
    r.raise_for_status()
    return r.json()


def fetch_sofascore_event(event_id: int):
    """Fetch live event data from SofaScore by event ID."""
    r = requests.get(
        f"https://api.sofascore.com/api/v1/event/{event_id}",
        headers=SOFA_HEADERS, timeout=10
    )
    if r.status_code != 200:
        return None
    return r.json().get("event")


def push_live_score(room_id: str, live_score: dict):
    """Update room.match_stats with current live score."""
    r = requests.patch(
        f"{SUPABASE_URL}/rest/v1/rooms?id=eq.{room_id}",
        headers=SUPABASE_HEADERS,
        json={"match_stats": {"live_score": live_score}},
        timeout=10
    )
    r.raise_for_status()


def process_rooms():
    rooms = get_live_rooms()
    if not rooms:
        print("  No rooms in match_live state.")
        return

    print(f"  Found {len(rooms)} live room(s).")

    for room in rooms:
        fixture_id = room.get("fixture_id")
        snapshot = room.get("fixture_snapshot") or {}
        home_name = snapshot.get("home", {}).get("name", "Home")
        away_name = snapshot.get("away", {}).get("name", "Away")

        if not fixture_id:
            continue

        event = fetch_sofascore_event(fixture_id)
        if not event:
            print(f"  [{room['id'][:8]}] Could not fetch event {fixture_id}")
            continue

        status = event.get("status", {}).get("description", "Unknown")
        home_score = event.get("homeScore", {}).get("current")
        away_score = event.get("awayScore", {}).get("current")
        minute = event.get("time", {}).get("played")

        live_score = {
            "home": home_score,
            "away": away_score,
            "minute": minute,
            "status": status,
            "home_name": home_name,
            "away_name": away_name,
            "updated_at": datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
        }

        push_live_score(room["id"], live_score)

        score_str = f"{home_score} - {away_score}" if home_score is not None else "- - -"
        min_str = f" {minute}'" if minute else ""
        print(f"  [{room['id'][:8]}] {home_name} {score_str} {away_name}  [{status}{min_str}]")


def main():
    print(f"MatchDraft live updater — polling every {POLL_INTERVAL}s. Ctrl+C to stop.\n")
    while True:
        now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC")
        print(f"[{now}]")
        try:
            process_rooms()
        except requests.RequestException as e:
            print(f"  Error: {e}")
        print()
        time.sleep(POLL_INTERVAL)


if __name__ == "__main__":
    main()
