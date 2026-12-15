# Runs from Strava

Progress → **5 km** shows your best 5 km, the gap to the next checkpoint target, recent runs with pace, and a box to
type a run in. Runs count toward the 5 km benchmark on Today and Train too.

## How runs get in

**Strava, directly (the main way).** The `strava` Edge Function (`supabase/functions/strava`) pulls runs from Strava's
API each time Progress opens (at most every 10 minutes): Run, Trail Run and Virtual Run, with moving time, distance and
Strava's own fastest 5 km inside each run. The first connect brings in the last 180 days.

Set up once, from Progress → 5 km → Connect Strava (the page walks you through it):
1. At strava.com/settings/api, create an app: name Health, category Data Importer, website
   https://alirghase.github.io/Health, Authorization Callback Domain `ruyopifsnvlkmzqbxnsi.supabase.co`.
2. Paste the Client ID and Client Secret into Progress and tap **Save and connect Strava**, then **Authorize** in Strava.

The client secret and Strava tokens live in `strava_app` and `strava_links`, which only the function can read
(no grants to the app or the public API). **Disconnect** revokes access at Strava and forgets the tokens; runs stay.

**Typed in.** Date, km and time (mm:ss) → Add. × deletes a run.

**Shortcut (not used).** `health_runs_sync` accepts `start|distance|duration` lines with the sync key, but iPhone
Shortcuts has no action that reads workouts (checked 13 Dec 2026: there is no "Find Workouts"), so nothing sends them. Since 15 Dec 2026 it is closed to the public API (`supabase/2026-12-15-close-runs-rpc.sql`); the file says how to reopen it.

## Database and function

`supabase/2026-12-13-runs.sql` (safe to run twice), then deploy `supabase/functions/strava` with JWT verification off
(it checks the session itself; Strava's redirect back carries no session). Test: `deno run -A supabase/functions/strava/test.ts`.
