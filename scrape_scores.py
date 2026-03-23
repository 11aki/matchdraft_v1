import time
import requests
from datetime import datetime

POLL_INTERVAL = 60  # seconds
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "application/json",
    "Referer": "https://www.sofascore.com/"
}


def get_team_id(team_name):
    """Search SofaScore for a team and return its ID."""
    r = requests.get(
        f"https://api.sofascore.com/api/v1/search/all?q={requests.utils.quote(team_name)}",
        headers=HEADERS, timeout=10
    )
    results = r.json().get("results", [])
    for item in results:
        if item.get("type") == "team":
            return item["entity"]["id"], item["entity"]["name"]
    return None, None


def get_live_score(team1, team2):
    """
    Check if a match between team1 and team2 is currently live.
    Returns the score if live, otherwise returns the latest result or next fixture.
    """
    # Find team IDs
    id1, _ = get_team_id(team1)
    id2, _ = get_team_id(team2)

    if not id1 or not id2:
        missing = team1 if not id1 else team2
        return {"error": f"Could not find team: {missing}"}

    # Check recent and upcoming events for team1, look for team2
    for endpoint in [f"/team/{id1}/events/last/0", f"/team/{id1}/events/next/0"]:
        r = requests.get(f"https://api.sofascore.com/api/v1{endpoint}", headers=HEADERS, timeout=10)
        for e in r.json().get("events", []):
            h_id = e["homeTeam"]["id"]
            a_id = e["awayTeam"]["id"]
            if id2 in (h_id, a_id):
                status = e.get("status", {}).get("description", "")
                hs = e.get("homeScore", {}).get("current", "-")
                aws = e.get("awayScore", {}).get("current", "-")
                minute = e.get("time", {}).get("played", "")
                kickoff = datetime.utcfromtimestamp(e["startTimestamp"]).strftime("%Y-%m-%d %H:%M UTC")
                return {
                    "home": e["homeTeam"]["name"],
                    "away": e["awayTeam"]["name"],
                    "score": f"{hs} - {aws}",
                    "status": status,
                    "minute": f"{minute}'" if minute else "",
                    "kickoff": kickoff,
                    "live": status in ("1st half", "2nd half", "Started", "In progress"),
                }

    return {"error": f"No match found between {team1} and {team2}"}


def fetch_scores():
    today = datetime.now().strftime("%Y-%m-%d")
    url = f"https://api.sofascore.com/api/v1/sport/football/scheduled-events/{today}"
    r = requests.get(url, headers=HEADERS, timeout=10)
    r.raise_for_status()
    return r.json().get("events", [])


def display_scores(events):
    if not events:
        print("  No matches today.")
        return

    # Group by tournament
    by_tournament = {}
    for e in events:
        t = e.get("tournament", {}).get("name", "Unknown")
        by_tournament.setdefault(t, []).append(e)

    for tournament, matches in sorted(by_tournament.items()):
        print(f"  {tournament}")
        for e in matches:
            home = e["homeTeam"]["name"]
            away = e["awayTeam"]["name"]
            hs = e.get("homeScore", {}).get("current", "-")
            aws = e.get("awayScore", {}).get("current", "-")
            status = e.get("status", {}).get("description", "")
            minute = e.get("time", {}).get("played", "")
            minute_str = f" {minute}'" if minute and status == "In progress" else ""
            print(f"    {home} {hs} - {aws} {away}  [{status}{minute_str}]")
        print()


def main():
    print(f"Polling SofaScore every {POLL_INTERVAL}s. Press Ctrl+C to stop.\n")
    while True:
        now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        print(f"[{now}]")
        try:
            events = fetch_scores()
            # Show live first, then all
            live = [e for e in events if e.get("status", {}).get("description") == "In progress"]
            if live:
                print(f"  --- LIVE ({len(live)} matches) ---")
                display_scores(live)
            else:
                print(f"  No live matches right now. Showing today's {len(events)} results:\n")
                display_scores(events)
        except requests.RequestException as e:
            print(f"  Error: {e}")
        print("-" * 50)
        time.sleep(POLL_INTERVAL)


if __name__ == "__main__":
    main()
