# Health

A web app for logging meals, workouts and body measurements, with daily check-ins and progress charts.
Built with HTML, CSS and JavaScript, with Supabase for signed-in storage and a service worker for offline access.

Live at **https://alirghase.github.io/Health/**. The home page (`index.html`) is **Today**; the Food tab described
below lives at [`food.html`](food.html) (it was `index.html` until the tabs were restructured). The tabs at
the bottom move between Today, Food, [Train](train.html) and [Progress](lab.html), and one home-screen icon (`manifest.webmanifest`, scoped to `/Health/` so other apps on the same site install on their own) opens them all. Same account everywhere.

## How it works

- **Target:** target weight × grams per kg (1.6–2.2, default 1.8), rounded to the nearest 5 g. Protein is set from the weight
  you're heading to, not today's, because extra fat doesn't need feeding with protein. Add your
  height and current weight to see your BMI now and at your target.
- **Logging:** pick a meal (breakfast, lunch, dinner, snacks), then tap a food. Use − and + to change
  the amount. **Undo** removes the last add.
- **By weight:** meat asks for grams (type any weight or tap 50–400 g in 50 g steps; each button shows
  its protein) and works out the protein from its per-100 g value. It remembers your last weight for
  each food. In the day's list, type a new weight or nudge it by 50 g.
- **Built-in foods:** staples (oats, honey, protein scoop, protein yoghurt, fruit), tinned fish,
  air-fried chicken breast and Roosters Hot & Spicy chicken tenders (weighed cooked; the tenders have
  half-pack buttons from the label), and a salmon fillet logged by its raw pack weight (474 g
  to start; type any weight). No ready meals. Values are typical UK label figures. Each
  food is listed once: anything in the Aldi range below isn't repeated as a generic item.
- **Calories:** every built-in food shows its calories next to its protein (per serving, or per 100 g
  for foods logged by weight). The day's total sits under the protein total, against the daily cap, with
  how much is left or how far over you are. Each meal and each logged food shows its calories. Every new entry
  stores its calories (the built-in food's value when it has none of its own), and saving a day fills in any
  missing ones from the built-in list.
- **Calorie target:** 2,000 kcal a day unless you set another in **Your targets**. The bar turns orange past it.
- **7-day average:** under today's calories, the average of the last 7 finished days that have food logged
  (today doesn't count until it's over) against 2,000: green up to 2,100, amber up to 2,300, red above.
  One day over doesn't sink the week; the average is the number to watch.
- **Finish logging?:** after 20:00, if today is under 1,500 kcal, the calorie line asks whether you've
  logged everything (a real day that low is almost always a half-logged one).
- **Burn estimate (settings only, rough):** resting burn (Katch–McArdle from lean mass once the Body section has your waist
  and neck, or failing that a smart-scale body-fat reading; otherwise Mifflin–St Jeor from weight, height and age) × 1.2 for a desk day, plus walking
  for your average steps beyond the ~5,000 a desk day already covers (default 10,000; about 0.5 kcal
  per kg per km). Gym and sport aren't counted. It can be 300+ kcal off, so it's only shown inside the
  settings and nothing on the main screen uses it.
- **Real burn (a check only, in the settings):** average calories eaten plus the weight lost (a least-squares
  trend × 7,700 kcal per kg) over the last 28 days, with your waist change. The first two weeks of a cut lose
  glycogen and water and would inflate it, so the window starts on day 14 of the plan (21 Dec 2026) or later, and
  it needs 20+ weigh-ins over 21+ days with food logged on 90% of them. A result outside 2,300–3,400 kcal is
  treated as noise and not shown. The target doesn't use it.
- **Maintenance calories (Progress tab):** what you'd eat to hold your weight. From day one it's a formula (Mifflin–St Jeor
  × 1.2, plus walking at your real average steps and ~200 kcal per logged strength session), shown as a ±300 kcal range.
  Once there are 14 clean days of data (after the plan's first two weeks, which drop water), it blends in your own number:
  average calories logged + weight trend × 7,700 kcal per kg, a third at 14 days and all of it at 28. It shows the deficit
  your calorie target makes, what you actually averaged over the last 7 logged days, and the calories for exactly 0.7% a week.
  Maths in `Score.maintenance` (score.js), tests in `tests/maintenance.test.js`.
- **Close the gap:** today, while protein is short of target, up to three one-tap options from foods you've
  eaten in the last 14 days that would close it (1–2 servings, or the grams of a by-weight food up to 400 g),
  preferring ones that fit the calories left.
- **Your usual:** with no search, the foods you've eaten in the last 21 days, the ones you have at the selected meal first.
  A usual food logged by weight shows the grams you had last time (from your newest entry, so it follows you across
  phones) and adds them in one tap; **Other amount ›** opens the weigh box. Tests: `tests/test_food_usual.py`.
- **Repeat a meal:** above Your usual, yesterday's meal for the slot you're adding to, and up to four meals you've
  had in that slot in the last 30 days (most often first). One tap logs them again; Undo takes them all back.
- **Repeat a day:** an empty day offers **Repeat my last logged day**, which copies every food from the
  most recent day you logged. Undo takes back the whole batch.
- **Aldi label figures (7 Dec 2026, aldi.co.uk):** porridge oats by dry weight with ½, 1 and 1½ mug buttons (a mug is
  90 g until you set your own in the weigh box), the Worldwide Foods rice pouches (pilau, lime & coriander, coconut and
  BBQ aren't published online, so they stay estimates), the three pasta pouches, Ashfields and Everyday Essentials
  chicken breast exactly as labelled (raw, weigh before cooking) plus a cooked Ashfields entry at a 75% yield, and the
  salmon range from each raw label at an 80% cooked yield (hot smoked and kiln roasted as labelled), and the frozen
  Alaska pollock fillets from the pack label (oven cooked, 1 fillet = 100 g: 22.7 g protein, 98 kcal; 11 Dec 2026).
- **Aldi range:** Aldi's salmon, trout, white fish, tuna, mackerel, chicken, turkey, beef and lamb, air-fried
  and weighed cooked (hot smoked fish is ready to eat). Each has quick buttons for 1 or 2 fillets or steaks
  at their typical cooked weight, so you can log without scales; weigh it for an exact figure.
- **Look it up:** any search of 3+ letters offers **Find “…” online**, which asks Open Food Facts for UK products with
  that name (one request per tap; only the search text is sent). Results show protein and calories per 100 g; a tap
  saves the food to **My foods** by weight and opens the weigh box. Open Food Facts is crowd-edited, so check the pack.
  Saving a food whose name only differs by case, spacing or "&" vs "and" doesn't add a duplicate. Tests: `tests/test_food_lookup.py`.
- **Your own foods:** type a name, its protein and (optionally) its calories; it's saved to **My foods**
  for one-tap adds.
- **Last 7 days:** protein or calories (switch at the top) for each day against its target. Tap a day
  to see or edit it.
- **Body:** weigh-ins happen on Today (a **Weigh in on Today ›** link), so this section is the tape
  measure: the waist chart and a small trend line for each tape measurement, plus body fat from a smart
  scale if you have one. Weight is shown as a number, not a chart. Saving tape measurements for a date
  updates that date's measures and keeps a weigh-in already logged that day.
- **Check-in:** **Copy for Claude** copies the last 28 days as plain text (targets, each logged day's
  protein and calories, averages, body measurements and the most-logged foods) to paste into Claude or
  another AI for a summary. Food starts at your first logged day if that's later, so earlier days don't
  count as missed. Signed in, it adds your Train sessions from the same 28 days (same account), with each
  lift's first and latest top set, and asks whether your lifts are holding while your waist drops. Nothing is
  sent anywhere; it only goes to the clipboard.
- **From Today:** Today's calories and protein rows, and its food nudges, open Food on **Add food** (`food.html#add`).
  "Log yesterday" opens yesterday (`#yesterday`), and an unlogged day opens that day (`#day=YYYY-MM-DD`); the picker
  says which day you're adding to. Tests: `tests/test_food_links.py`.
- **New day:** coming back to the app on a new day always jumps to today, so breakfast never lands on yesterday.

Add it to your home screen for an app icon (`manifest.webmanifest`).

## Runs (Strava)

Progress pulls runs straight from Strava's API through the `strava` Edge Function, and shows the best 5 km (Strava's own
fastest 5 km inside a run, or a 5 km+ run at average pace), recent runs with pace, and the gap to the next 5 km
checkpoint. Runs also count toward the 5 km benchmark on Today and Train, and can be typed in. Setup and details:
[`shortcut/RUNS.md`](shortcut/RUNS.md). Database: [`supabase/2026-12-13-runs.sql`](supabase/2026-12-13-runs.sql).

## Weight page

**https://alirghase.github.io/Health/weight.html** does one thing: the morning weigh-in. Add it to
your home screen on its own (`weight.webmanifest` opens straight to it).

- The number starts at your last weigh-in, so most mornings are a tap or two on − / + (hold to keep
  stepping) and **Save**. Tap the date to fill in or correct another day. A jump of more than 4 kg asks
  you to tap Save again.
- Under it: your 7-day average, kg to go to the goal (Protein Log's target weight; nothing until one is
  set), and a small line of the last 30 days.

Weigh-ins are the same `weight` in the Body section's `body_measurements` rows, so they show up here
and in Protein Log alike; saving keeps anything else measured that day. Signed in, it uses the same
session as Protein Log on this browser, and with no signal a weigh-in waits on the phone and uploads
later. Signed out, it saves in the same browser store as Protein Log.

## Train page

**https://alirghase.github.io/Health/train.html** is the Train tab: a fixed week, the same every week, in two
phases. Open it and today's session is there, worked out from the date: one line (`Tuesday · Legs 1 · 4 moves ·
~40 min`), then the moves.

- **Phase 1, Home** (room only, a 10–15 kg backpack): Mon Upper 1, Tue Legs 1, Wed Zone 2 run-walk + mobility,
  Thu Upper 2, Fri Legs 2 + one max set of push-ups, Sat parkrun (steady), Sun rest. Every set 1–2 reps short of
  failure. With no pull-up bar, each bar move has a stand-in (backpack rows, towel door rows, a backpack grip hold);
  tick "I have a pull-up bar" at the bottom of the page and the negatives and hangs take their place.
- **Phase 2, Gym:** Mon Squat, Tue Bench, Wed easy run (30→45 min), Thu Deadlift (+ paused squat at ~80% of
  Monday), Fri Pull (+ paused bench at ~87% of Tuesday, push-up max set), Sat parkrun (tempo), Sun rest. Switch phase
  with the small Home/Gym control at the bottom, the first day you train in the gym. Gym week 1 is one set fewer.
- **Missed days:** if Mon, Tue, Thu or Fri this week has nothing logged, a red line says so ("Missed Mon Upper 1:
  do it today.") and opens that session; it's saved under today's date with that day's session id.
- **Rest day:** says so and lists the next session.
- **Logging:** each move shows sets × reps, reps to leave in the tank and rest. Type each set (and the kg); the
  numbers already in the boxes are today's aim, and "✓ Aim" fills them in for a move done as prescribed. Main
  lifts ask how many reps were left on the last set. Typing a set starts the rest countdown in the Save bar; holds
  have a stopwatch. Tap a move for how to do it, its levels and its line.
- **Progression:** main lifts (squat, bench, deadlift, OHP) use double progression: all 3 sets at the top of the
  range with a rep left adds 5 kg (squat, deadlift) or 2.5 kg (bench, OHP); two sessions running with a set under
  the bottom drops 5%. Secondary lifts take the smallest jump once every set hits the top. Pull-ups add one rep to
  one set each session, go weighted (+2.5 kg) at 4 × 8, and go back to negatives under 3 strict. Bodyweight moves
  add a rep (or 5 s) a set up to the top, then offer the next level. Runs add 5 minutes a week.
- **Deloads:** gym weeks 6, 12, 17 and 21, counted from the week of the first Gym-phase session: two sets, same
  weights.
- **Checkpoints** (7 Feb, 4 Apr, 6 Jun 2027): no test day. The sessions that week carry a note: one top set at
  RIR 0 on the main lift (a max set on bodyweight days), parkrun all-out.
- **Furthest behind:** only the one benchmark furthest behind its next checkpoint, best against target.
  Pull-ups 3/8/12, push-ups 25/33/40, bench 55/65/80 kg × 5, squat 60/80/110, deadlift 80/110/140,
  5 km 30:00/27:00/under 25:00. Gym lifts count from the Gym phase.

Signed in, a session is one row in the `workouts` table: id `date_session`, where the date is the day the session
was opened for (not when Save was tapped) and the session is `home-mon` … `home-sat` or `gym-mon` … `gym-sat`.
Entries are `{ "versionId": [{ reps } or { secs }, plus kg when weighted, plus rir on a main lift's last set], … }`.
Rows from the old plans (`home-a` … `gym-d`, `test`, `max`) still show as history and count for the same moves.
Signed out, rows are kept in local storage (`train:v2`). On sign-in they are moved online: rows not online are
added, a row already online gains only the moves it lacks (online sets win), and the local copy is kept under
`train:moved-online:<time>`. Settings: `train:phase`, `train:phase-since`, `train:bar`, `train:version` (levels).

- **Targets that follow you:** benchmarks live in `score.js` and move with what you log. Lifts recalibrate once: two weeks after your first set of 5, June = that start + 20 kg bench, +40 squat, +45 deadlift (within 10 kg below and 20 kg above the original goal), with earlier checkpoints on the line to it. Beat a checkpoint and later targets rise by the same margin; miss one and it stays, shown as behind. Today's checkpoint line and Train's benchmark both use these, and say when a target was updated.

## Progress page

**https://alirghase.github.io/Health/lab.html** is the Progress tab: the week and the trend. Today
([index.html](index.html)) owns the daily checklist, next action, warnings and weigh-in. Every score, streak,
trend and target comes from [`score.js`](score.js), so Progress and Today never disagree.

**Your weight plan is private.** Start weight, milestone and final goal are not in this repo. They live in
`protein_profile.plan` (readable only by you, through row level security) and load after sign-in via
[`plan.js`](plan.js). See `supabase/2026-12-12-private-plan.sql`.

- **This week:** won days Monday to Sunday (a day is won at 4 of 5 points with calories passed; unlogged is a
  miss). Finished week: 7 = A, 6 = PASS, 5 = SHORT, 4 or fewer = MISS; while it's running, "x won, y lost, z to
  play". Then the streak of won days and last week's grade.
- **Last week:** the Sunday review. The last finished Mon–Sun week against the one before: trend weight, waist,
  average calories and days in 1,500–2,000, protein days (150 g+), average steps and 10k days, sessions out of 4
  (any Train row on a date counts) and won days.
- **Trend to your milestone:** the EMA trend, the plan line (0.7% of body weight a week from your start weight on
  7 Dec), kg to the milestone, pace in % body weight a week and the ETA, once there are 10 weigh-ins over 14 days.
  Until then it says how many it has. A progress bar from start to milestone. Signed out, only the trend shows.
- **Goal projection** (under the bar): "At this pace you'll hit <milestone> by <date>". It starts from today's trend
  (not one noisy morning) and goes down 0.7% of body weight a week, compounding (`Score.projection`). A chart shows
  your weigh-ins and trend, a grey line at the milestone, the dashed projection to the date, and the dotted plan line
  so you can see if you're ahead or behind. Also the date for your final goal and, after 10 weigh-ins over 14 days,
  the date at your own measured pace.
- **Supplements:** one tap to tick (it keeps the time), grouped Morning, With food and Before bed. Edit the list in place.
  Not part of the score.
- **Skin and hair:** a daily tick list. Face morning and night (cleanser, then moisturiser, SPF in the morning),
  exfoliating cleanser every 3 nights, shampoo every other day and any day you train, conditioner every wash,
  plus a 7-day plan of what's due. Not part of the score.
- **Charts:** weight (each morning as a dot, the trend as the line), waist, protein, calories, steps and each Train
  lift's top weight or best set, over 30 days, 90 days or everything. Touch a chart to read a day.
- **iPhone Health** (bottom, folded): an Apple Shortcut sends steps from the Health app (see
  [health-setup.html](health-setup.html)). It calls `health_sync` with a per-account sync key; only the key's
  SHA-256 is stored, and the function can only add Health rows to the key's own account. If the last sync is
  over 36 hours old a red note says so: set an iPhone automation to run the Shortcut daily at 21:00. A run on a locked
  phone sends nothing (Health is locked too), so Today shows **Sync now** (runs the Shortcut) whenever yesterday's steps
  are missing, and health-setup.html suggests a second automation that fires when you open an app.

The check-in, "What moves what", the rings and the distance, flights, speed, energy and water charts are gone
from the page; their data stays in the database.

Its tables (`health_days`, `health_sync_keys`, `lab_settings`, `lab_days`) are in [`supabase/setup.sql`](supabase/setup.sql) with
the rest.

## Saving

**Signed in** (email and password), the log is saved online in Supabase and shows up on any device
you sign in on. One account works on every tab. Row-level security means each account can only read and write its
own rows. The key in `food.html` is Supabase's publishable key, which is public by design. The first
sign-in on a browser moves any log saved there into the account: its foods are merged into the days already
online by entry id, settings already online win, and a dated copy of the local log is kept in the browser
(`protein-log:v1:moved-online:<time>`).

**Food never overwrites the day online.** Every change (a food added, changed or removed, tape measurements,
settings, custom foods) first goes into an outbox on the phone (`protein-log:v1:outbox:<user id>` in local
storage), as operations rather than whole rows. Nothing is written online until a load from the server has
succeeded. Each write then reads the row and merges the change into it by entry id, so foods logged on another
device, or ones this page failed to load, are never dropped; custom foods are added and removed the same way.
If the load fails, a banner says so with a **Retry** button, and your changes stay on the phone (and on
screen) until a load works, then go online. Closing the app, losing signal or switching apps doesn't lose
them: they're laid back on top of the server copy after every reload.

**Offline and slow signal.** `sw.js` (a service worker) keeps a copy of the pages, scripts and supabase-js. Pages
load from the network first, so a new version shows on the next open; with no signal, or none after 3 seconds, the
cached copy opens instead. Your data and sign-in always go to Supabase and are never cached by it.
Tests: `tests/test_offline.py`.

**Signed out**, the page still works, but the log is saved only in that browser's local storage,
and clearing the browser deletes it.

## Development

Plain HTML, CSS and JavaScript, no build step; the Food tab is `food.html`. `supabase-js` and the fonts load
from CDNs.

The tables (`protein_days`, one row per logged day, and `protein_profile`, one row per account, which
also holds age and steps a day for the burn estimate) and
their row rules are in [`supabase/setup.sql`](supabase/setup.sql), which builds every table on a fresh
Supabase project.
