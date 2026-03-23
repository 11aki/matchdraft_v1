import os
import time
import requests
from datetime import datetime

API_KEY = "aba750d5966343798146fe3e95442d17"
BASE_URL = "http://api.football-data.org/v4"
AREA_ID = 2267
POLL_INTERVAL = 60  # seconds


def get_headers():
    return {"X-Auth-Token": API_KEY}


def fetch_area_matches():
    url = f"{BASE_URL}/matches"
    params = {"areas": AREA_ID, "status": "LIVE,IN_PLAY,PAUSED,FINISHED"}
    response = requests.get(url, headers=get_headers(), params=params)
    response.raise_for_status()
    return response.json()


def display_scores(data):
    matches = data.get("matches", [])
    if not matches:
        print("  No recent matches found for this area.")
        return

    for match in matches:
        home = match["homeTeam"]["name"]
        away = match["awayTeam"]["name"]
        score = match["score"]["fullTime"]
        ht_score = match["score"]["halfTime"]
        status = match["status"]
        competition = match["competition"]["name"]
        utc_date = match.get("utcDate", "")

        home_goals = score["home"] if score["home"] is not None else "-"
        away_goals = score["away"] if score["away"] is not None else "-"

        print(f"  [{competition}] {home} {home_goals} - {away_goals} {away}  |  Status: {status}")
        if status in ("IN_PLAY", "PAUSED", "FINISHED"):
            ht_h = ht_score["home"] if ht_score["home"] is not None else "-"
            ht_a = ht_score["away"] if ht_score["away"] is not None else "-"
            print(f"    Half-time: {ht_h} - {ht_a}  |  Kickoff: {utc_date}")
        else:
            print(f"    Kickoff: {utc_date}")


def main():
    if not API_KEY:
        print("Warning: FOOTBALL_API_KEY env var not set. Requests may be rejected.")

    print(f"Polling area {AREA_ID} every {POLL_INTERVAL}s. Press Ctrl+C to stop.\n")

    while True:
        now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC")
        print(f"[{now}] Fetching latest scores...")
        try:
            data = fetch_area_matches()
            display_scores(data)
        except requests.HTTPError as e:
            print(f"  HTTP error: {e.response.status_code} - {e.response.text}")
        except requests.RequestException as e:
            print(f"  Request failed: {e}")

        print()
        time.sleep(POLL_INTERVAL)


if __name__ == "__main__":
    main()
