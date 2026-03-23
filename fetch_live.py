"""
Fetches currently live football matches from SofaScore and writes them
to fixtures_cache with status='LIVE'. Run this before starting a game
to populate the Live Now section on the match selection screen.
"""
import json
import requests
from datetime import datetime

SUPABASE_URL = "https://hlunmwfjukdotmmnbogq.supabase.co"
SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhsdW5td2ZqdWtkb3RtbW5ib2dxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQxODQxODksImV4cCI6MjA4OTc2MDE4OX0.N74GCs0rTXTx83e0VgFwiO1v84knWQnlF20PROkp_Gc"

SOFA_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "application/json",
    "Referer": "https://www.sofascore.com/",
}
SUPABASE_HEADERS = {
    "apikey": SUPABASE_KEY,
    "Authorization": f"Bearer {SUPABASE_KEY}",
    "Content-Type": "application/json",
    "Prefer": "resolution=merge-duplicates",
}

def fetch_live_matches():
    r = requests.get(
        "https://api.sofascore.com/api/v1/sport/football/events/live",
        headers=SOFA_HEADERS, timeout=10
    )
    r.raise_for_status()
    return r.json().get("events", [])


def clear_old_live():
    """Remove stale LIVE entries from previous runs."""
    requests.delete(
        f"{SUPABASE_URL}/rest/v1/fixtures_cache?status=eq.LIVE",
        headers=SUPABASE_HEADERS, timeout=10
    )


def upsert_live(events):
    rows = []
    for e in events:
        t = e.get("tournament", {})
        cat = t.get("category", {})
        status_desc = e.get("status", {}).get("description", "Live")
        minute = e.get("time", {}).get("played")
        score_home = e.get("homeScore", {}).get("current", 0)
        score_away = e.get("awayScore", {}).get("current", 0)

        rows.append({
            "id": e["id"],
            "league_id": t.get("id", 0),
            "league_name": t.get("name", "Unknown"),
            "league_country": cat.get("name", ""),
            "league_logo": None,
            "home_team_id": e["homeTeam"]["id"],
            "home_team_name": e["homeTeam"]["name"],
            "home_team_logo": None,
            "away_team_id": e["awayTeam"]["id"],
            "away_team_name": e["awayTeam"]["name"],
            "away_team_logo": None,
            "kickoff_at": datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
            "venue": None,
            "status": "LIVE",
            # Store score + minute in venue field temporarily — no, use a separate approach
            # Actually just store the status description and minute in league_logo (hack-free below)
        })
        # Annotate the name so the UI can show score
        rows[-1]["home_team_name"] = e["homeTeam"]["name"]
        rows[-1]["away_team_name"] = e["awayTeam"]["name"]
        # Store live score in league_logo as JSON string (temporary, only for LIVE rows)
        rows[-1]["league_logo"] = json.dumps({
            "home_score": score_home,
            "away_score": score_away,
            "minute": minute,
            "status": status_desc,
        })

    if not rows:
        return 0

    r = requests.post(
        f"{SUPABASE_URL}/rest/v1/fixtures_cache",
        headers=SUPABASE_HEADERS,
        json=rows,
        timeout=15
    )
    r.raise_for_status()
    return len(rows)


def main():
    print("Fetching live matches from SofaScore...")
    matches = fetch_live_matches()
    print(f"Found {len(matches)} live matches")

    print("Clearing old LIVE entries...")
    clear_old_live()

    if not matches:
        print("No live matches to insert.")
        return

    count = upsert_live(matches)
    print(f"Inserted {count} live matches into fixtures_cache.")

    for e in matches:
        status = e.get("status", {}).get("description", "")
        minute = e.get("time", {}).get("played", "")
        sh = e.get("homeScore", {}).get("current", 0)
        sa = e.get("awayScore", {}).get("current", 0)
        min_str = f" {minute}'" if minute else ""
        print(f"  [{e.get('tournament',{}).get('name')}] "
              f"{e['homeTeam']['name']} {sh}-{sa} {e['awayTeam']['name']} "
              f"[{status}{min_str}]")


if __name__ == "__main__":
    main()
