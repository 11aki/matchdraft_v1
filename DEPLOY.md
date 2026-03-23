# MatchDraft — Deployment Guide

## What you're deploying

A head-to-head prediction drinking game. Two players join a room, draft predictions about a real football match, and whoever gets more right makes the other person drink.

**Stack:** React + Vite + Tailwind → Vercel. Supabase (Postgres + Realtime + Edge Functions). API-Football for fixture data.

**Cost:** $0. Everything runs on free tiers.

---

## Prerequisites

- [ ] Node.js 18+ installed
- [ ] Supabase CLI installed: `npm i -g supabase`
- [ ] Vercel CLI installed: `npm i -g vercel`
- [ ] API-Football account at [api-sports.io](https://dashboard.api-football.com/) (free tier = 100 req/day)

---

## Step 1: Create Supabase project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard)
2. "New Project" → name it `matchdraft`, pick closest region, set DB password
3. Wait ~2 min for provisioning
4. Go to **Settings → API** and save these 3 values:

| Value | Where to find | What it's for |
|-------|--------------|---------------|
| `SUPABASE_URL` | Project URL | Frontend + Edge Functions |
| `SUPABASE_ANON_KEY` | anon / public | Frontend client |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role / secret | Edge Functions + cron |

**Done when:** You have all 3 values saved.

---

## Step 2: Run the schema migration

1. Dashboard → **SQL Editor**
2. Paste the entire contents of `supabase/migrations/00001_initial_schema.sql`
3. Click **Run**

This creates:
- 3 tables: `rooms`, `picks`, `fixtures_cache`
- RLS disabled on all (intentional — triggers are the security layer)
- RPCs: `create_room()`, `join_room()`, `select_fixture()`
- Triggers: guest join validation, pick validation, draft advancement
- Realtime publications on `rooms` and `picks`

**Done when:** No errors in SQL editor. All 3 tables visible in Table Editor.

---

## Step 3: Verify Realtime

1. Dashboard → **Database → Replication**
2. Confirm `rooms` and `picks` are in the `supabase_realtime` publication
3. If not, run in SQL Editor:
   ```sql
   ALTER PUBLICATION supabase_realtime ADD TABLE rooms;
   ALTER PUBLICATION supabase_realtime ADD TABLE picks;
   ```

**Done when:** Both tables listed in Replication tab.

---

## Step 4: Enable required extensions

1. Dashboard → **Database → Extensions**
2. Enable `pg_cron` (search for it, toggle on)
3. Enable `pg_net` (search for it, toggle on)

**Done when:** Both extensions show as enabled.

---

## Step 5: Store the API-Football key

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set API_FOOTBALL_KEY=your_api_football_key_here
```

Or: Dashboard → **Edge Functions → Secrets** → Add `API_FOOTBALL_KEY`.

**Done when:** `supabase secrets list` shows `API_FOOTBALL_KEY`.

---

## Step 6: Deploy Edge Functions

First, make sure you're linked to your Supabase project. Run this from the `matchdraft/` root (the directory that contains the `supabase/` folder):

```bash
cd matchdraft

# Link to your remote project (if not already done in Step 5)
supabase link --project-ref YOUR_PROJECT_REF

# Verify the CLI can see the functions
ls supabase/functions/
# Should show: _shared/ auto-pick/ cleanup-rooms/ fetch-fixtures/ resolve-match/

# Deploy all 4 functions
supabase functions deploy fetch-fixtures --no-verify-jwt
supabase functions deploy resolve-match --no-verify-jwt
supabase functions deploy auto-pick --no-verify-jwt
supabase functions deploy cleanup-rooms --no-verify-jwt
```

`--no-verify-jwt` is required because there's no Supabase Auth.

**If you get "Entrypoint path does not exist":** Make sure you're running the command from the project root (the directory that contains `supabase/`), NOT from inside `supabase/functions/`. The CLI looks for `supabase/functions/<name>/index.ts` relative to your current directory.

**Done when:** All 4 functions show as "Active" in Dashboard → Edge Functions.

---

## Step 7: Set up pg_cron jobs

First, set the required database settings:

```sql
-- Run in SQL Editor
ALTER DATABASE postgres SET app.settings.supabase_url = 'https://YOUR_PROJECT_REF.supabase.co';
ALTER DATABASE postgres SET app.settings.service_role_key = 'your-service-role-key-here';
```

Then paste and run `supabase/migrations/00002_cron_jobs.sql`.

**Alternative (if pg_net isn't available):** Use [cron-job.org](https://cron-job.org) (free):

| Job | URL | Schedule | Headers |
|-----|-----|----------|---------|
| auto-pick | `POST https://YOUR_REF.supabase.co/functions/v1/auto-pick` | Every 1 min | `Authorization: Bearer SERVICE_ROLE_KEY` |
| resolve-match | `POST https://YOUR_REF.supabase.co/functions/v1/resolve-match` | Every 30 min | same |
| cleanup-rooms | `POST https://YOUR_REF.supabase.co/functions/v1/cleanup-rooms` | Daily 04:00 UTC | same |

**Done when:** `SELECT * FROM cron.job;` shows 3 jobs, or external cron is configured.

---

## Step 8: Seed fixture data

Invoke fetch-fixtures to populate the cache:

```bash
curl -X POST \
  'https://YOUR_REF.supabase.co/functions/v1/fetch-fixtures' \
  -H 'Authorization: Bearer YOUR_ANON_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"league_id": 39}'
```

Repeat for each league you want (39=EPL, 140=La Liga, etc.), or send `{}` to fetch all.

**Done when:** `SELECT count(*) FROM fixtures_cache;` returns > 0.

---

## Step 9: Deploy frontend to Vercel

1. Create `.env` from `.env.example`:
   ```
   VITE_SUPABASE_URL=https://YOUR_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhb...your-anon-key
   ```

2. Install and build locally to verify:
   ```bash
   cd matchdraft
   npm install
   npm run dev
   # Open http://localhost:5173 — should see the landing page
   ```

3. Deploy to Vercel:
   ```bash
   vercel
   # Follow prompts, accept defaults
   # Set environment variables when prompted, or add them in Vercel dashboard
   ```

   Or push to GitHub and import in [vercel.com/new](https://vercel.com/new).

   In Vercel dashboard → Settings → Environment Variables, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

**Done when:** Site is live on a `.vercel.app` URL. Landing page loads. You can enter a name and create a room.

---

## Step 10: Smoke test

1. Open the app in two browser tabs (or two phones)
2. Tab 1: Enter name, click "Create Room" → note the room code
3. Tab 2: Enter name, paste code, click "Join"
4. Tab 1 should auto-transition to match selection
5. Pick a fixture
6. Both tabs should show the draft board
7. Alternate picks between tabs
8. After 10 picks, both transition to match_live

**Done when:** You complete a full draft with 10 picks across 2 browser tabs.

---

## Troubleshooting

**"Room not found"** → Check that the code is exactly 6 chars, uppercase. The `rooms` table has a unique constraint.

**No fixtures showing** → Run `fetch-fixtures` Edge Function manually (Step 8). Check Edge Function logs in Dashboard.

**Draft timer not enforcing** → Check pg_cron jobs are running: `SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;`

**Picks failing** → Check the trigger error message. Common causes: wrong `pick_number` (must match `rooms.draft_pick_number`), wrong `player_id` (must match `rooms.current_drafter`).

**Realtime not working** → Verify tables are in the `supabase_realtime` publication (Step 3).

---

## Project structure

```
matchdraft/
├── .env.example                    # Environment variables template
├── index.html                      # Vite entry HTML
├── package.json                    # Dependencies (React, Supabase, React Router)
├── postcss.config.js               # PostCSS for Tailwind
├── tailwind.config.js              # Tailwind configuration
├── tsconfig.json                   # TypeScript config
├── tsconfig.node.json              # TypeScript config for Vite
├── vercel.json                     # SPA rewrites
├── vite.config.ts                  # Vite config
│
├── src/
│   ├── main.tsx                    # React entry point
│   ├── App.tsx                     # Router: / and /room/:code
│   ├── types.ts                    # All TypeScript types (mirrors DB schema)
│   │
│   ├── lib/
│   │   ├── supabase.ts             # Supabase client (NO auth)
│   │   └── predictions.ts          # 20-prediction catalog
│   │
│   ├── hooks/
│   │   ├── useAuth.ts              # sessionStorage UUID + display name
│   │   ├── useRoom.ts              # Room RPCs + realtime subscription
│   │   ├── useFixtures.ts          # Browse fixtures_cache + refresh
│   │   ├── useDraft.ts             # Snake draft engine + realtime picks
│   │   └── useResults.ts           # Read resolved picks from DB
│   │
│   ├── components/
│   │   └── ui.tsx                  # Button, Card, PredictionChip, TimerRing, etc.
│   │
│   ├── pages/
│   │   ├── LandingPage.tsx         # Create/join room
│   │   └── RoomPage.tsx            # State-driven: waiting → match_selection → drafting → match_live → results
│   │
│   └── index.css                   # Global styles, Tailwind directives, animations
│
└── supabase/
    ├── migrations/
    │   ├── 00001_initial_schema.sql  # Tables, triggers, RPCs, grants
    │   └── 00002_cron_jobs.sql       # pg_cron scheduled jobs
    │
    └── functions/
        ├── _shared/
        │   ├── supabase-client.ts    # Service-role client for Edge Functions
        │   ├── api-football-client.ts # API-Football HTTP client with types
        │   ├── constants.ts          # Leagues, season, prediction keys
        │   └── resolver.ts           # Prediction resolution engine
        │
        ├── fetch-fixtures/
        │   └── index.ts              # Fetch upcoming fixtures → fixtures_cache
        │
        ├── resolve-match/
        │   └── index.ts              # Resolve picks for finished matches
        │
        ├── auto-pick/
        │   └── index.ts              # Enforce 30s draft timer
        │
        └── cleanup-rooms/
            └── index.ts              # Prune stale rooms + old fixtures
```
