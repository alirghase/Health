# Runs from Strava

Strava saves each run to Apple Health as a running workout. Send to Lab picks them up and the Progress tab
shows them under **5 km**: your best 5 km (runs of 5 km or more, at their average pace), recent runs and pace,
against the next checkpoint target. The same runs count toward the 5 km benchmark on Today and Train.

Once, in Strava: **Settings → Applications, Services, and Devices → Health**, connect it and allow it to write workouts.

## Add it to Send to Lab (iPhone, about 2 minutes, no re-signing)

Add these at the **very end** of Send to Lab, after everything else. If you have no runs that week, it sends
an empty list and the app says "Synced 0 runs". If this part ever fails, steps and weight were already sent.

1. Shortcuts → Send to Lab → tap **•••** to edit. Scroll to the bottom.
2. Search actions for **Find Workouts** and add it. Filter: **Type is Running**, **Start Date is in the last 14 days**.
3. Add **Repeat with Each** with Workouts as its input.
4. Inside the repeat, add **Text** and build this line (tap a variable, then **Repeat Item** and pick the property):
   `Start Date` | `Distance` | `Duration`
   For Start Date, tap it → Date Format **Custom** → `yyyy-MM-dd'T'HH:mm`. Type the two `|` characters yourself.
   It should read like `2026-12-13T11:40|5.02 km|25:34`.
5. Below **End Repeat**: long-press the last **Get Contents of URL** → Duplicate, and drag the copy to the bottom.
   In the copy:
   - change the end of the URL from `health_sync` to `health_runs_sync`;
   - in the request body, delete `speed` and add a Text field named `runs` whose value is **Repeat Results**.
6. Tap Done and run it once. The Progress tab shows the run, and iPhone Health lists "runs" in the last sync.

Distance can be km, mi or m. Duration can be `25:34`, `1:02:10`, `25 min 34 sec` or a number of seconds.
Runs faster than 2:30/km or slower than 20:00/km are skipped as GPS glitches or walks.

## No Shortcut? Type it in

Progress → 5 km → date, distance and time (mm:ss) → **Add**. Tap × on a run to delete it.

## Database (once)

Run `supabase/2026-12-13-runs.sql` in the Supabase SQL editor. It adds the `health_runs` table and the
`health_runs_sync` function and changes nothing that exists. Safe to run twice.
