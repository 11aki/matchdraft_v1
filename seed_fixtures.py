import requests
from datetime import datetime, timedelta

SUPABASE_URL = "https://hlunmwfjukdotmmnbogq.supabase.co"
SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhsdW5td2ZqdWtkb3RtbW5ib2dxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQxODQxODksImV4cCI6MjA4OTc2MDE4OX0.N74GCs0rTXTx83e0VgFwiO1v84knWQnlF20PROkp_Gc"

SOFA_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "application/json",
    "Referer": "https://www.sofascore.com/"
}

SUPABASE_HEADERS = {
    "apikey": SUPABASE_KEY,
    "Authorization": f"Bearer {SUPABASE_KEY}",
    "Content-Type": "application/json",
    "Prefer": "resolution=merge-duplicates",
}

# Tournaments to include (SofaScore name + category)
TARGET_TOURNAMENTS = [
    ("Premier League", "England"),
    ("UEFA Champions League", None),   # category not needed, name is unique enough
    ("Champions League", None),
]


def is_target(event):
    t_name = event.get("tournament", {}).get("name", "")
    c_name = event.get("tournament", {}).get("category", {}).get("name", "")
    for name, cat in TARGET_TOURNAMENTS:
        if name.lower() in t_name.lower():
            if cat is None or cat.lower() in c_name.lower():
                return True
    return False


def fetch_fixtures_for_date(date_str):
    r = requests.get(
        f"https://api.sofascore.com/api/v1/sport/football/scheduled-events/{date_str}",
        headers=SOFA_HEADERS, timeout=10
    )
    r.raise_for_status()
    return r.json().get("events", [])


def event_to_row(e):
    t = e.get("tournament", {})
    cat = t.get("category", {})
    return {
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
        "kickoff_at": datetime.utcfromtimestamp(e["startTimestamp"]).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "venue": e.get("venue", {}).get("name") if e.get("venue") else None,
        "status": "NS",
    }


def upsert_fixtures(rows):
    r = requests.post(
        f"{SUPABASE_URL}/rest/v1/fixtures_cache",
        headers=SUPABASE_HEADERS,
        json=rows,
        timeout=15
    )
    r.raise_for_status()
    return r


def main():
    today = datetime.utcnow().date()
    dates = [(today + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(21)]

    all_rows = []
    for date_str in dates:
        events = fetch_fixtures_for_date(date_str)
        matches = [event_to_row(e) for e in events if is_target(e)]
        if matches:
            print(f"  {date_str}: {len(matches)} fixtures")
            all_rows.extend(matches)

    if not all_rows:
        print("No fixtures found.")
        return

    print(f"\nUpserting {len(all_rows)} fixtures into Supabase...")
    # Upsert one at a time (Supabase bulk insert can 500 on large batches)
    for i, row in enumerate(all_rows):
        upsert_fixtures([row])
        if (i + 1) % 10 == 0:
            print(f"  {i + 1}/{len(all_rows)} inserted...")

    print("\nDone! Fixtures in DB:")
    for row in all_rows:
        kickoff = row["kickoff_at"][:16].replace("T", " ")
        print(f"  [{row['league_name']}] {row['home_team_name']} vs {row['away_team_name']}  {kickoff}")


if __name__ == "__main__":
    main()
