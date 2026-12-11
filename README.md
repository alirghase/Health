# Health

Log protein and calories by meal through the day, against a protein target set from your target
weight and an estimate of what you burn.

Live at **https://alirghase.github.io/Health/**. It's the Food tab of one app, **Health**: the tabs at
the bottom move between Food, [Weight](weight.html), [Train](train.html) and [Lab](lab.html),
and one home-screen icon (`manifest.webmanifest`, scoped to `/Health/` so other apps on the same site install on their own) opens all three. Same account everywhere.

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
  for foods logged by weight). The day's total sits under the protein total, against an estimate of
  what you burn, with how far under or over you are. Each meal and each logged food shows its calories.
- **Calorie target:** you choose it in the settings (2,200 kcal a day until you do). The bar turns orange
  past it. The settings show it next to your estimated burn, so you can see the deficit.
- **Burn estimate:** resting burn (Katch–McArdle from lean mass once the Body section has your waist
  and neck, or failing that a smart-scale body-fat reading; otherwise Mifflin–St Jeor from weight, height and age) × 1.2 for a desk day, plus walking
  for your average steps beyond the ~5,000 a desk day already covers (default 10,000; about 0.5 kcal
  per kg per km). Gym and sport aren't counted.
- **Real burn (a check only):** once there are 6+ weigh-ins over 14+ days in the last 28, with food
  logged on 80% of those days, the settings show what you actually burn: average calories eaten plus
  the weight lost (a least-squares trend × 7,700 kcal per kg), with your waist change over the same
  days. The target doesn't use it.
- **Close the gap:** today, while protein is short of target, up to three one-tap options from foods you've
  eaten in the last 14 days that would close it (1–2 servings, or the grams of a by-weight food up to 400 g),
  preferring ones that fit the calories left.
- **Macros:** under calories, a donut of where the day's calories come from (protein, carbs, fat) with grams of
  each, and fibre against 30 g a day. Every built-in food has carbs, fat and fibre (typical UK label and USDA values,
  checked against its protein and calories); your own foods count once they have them.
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
- **Your own foods:** type a name, its protein and (optionally) its calories; it's saved to **My foods**
  for one-tap adds.
- **Last 7 days:** protein or calories (switch at the top) for each day against its target. Tap a day
  to see or edit it. Below it, the average
  calories over the finished days, how far under or over your burn that is, and what that means in kg
  of fat a week.
- **Body:** a quick weigh-in box (shows the 7-day average against the week before), the waist chart,
  and a small trend line for each tape measurement, plus body fat from a smart scale if you have one.
  Weight is shown as a number, not a chart.
- **Check-in:** **Copy for Claude** copies the last 28 days as plain text (targets, each logged day's
  protein and calories, averages, body measurements and the most-logged foods) to paste into Claude or
  another AI for a summary. Food starts at your first logged day if that's later, so earlier days don't
  count as missed. Signed in, it adds your Train sessions from the same 28 days (same account), with each
  lift's first and latest top set, and asks whether your lifts are holding while your waist drops. Nothing is
  sent anywhere; it only goes to the clipboard.
- **Example week:** a sample rotation of two main proteins a day (chicken, sardines, white fish and
  red meat), with the day you're viewing highlighted.

Add it to your home screen for an app icon (`manifest.webmanifest`).

## Weight page

**https://alirghase.github.io/Health/weight.html** does one thing: the morning weigh-in. Add it to
your home screen on its own (`weight.webmanifest` opens straight to it).

- The number starts at your last weigh-in, so most mornings are a tap or two on − / + (hold to keep
  stepping) and **Save**. Tap the date to fill in or correct another day. A jump of more than 4 kg asks
  you to tap Save again.
- Under it: your 7-day average, kg to go to the goal (Protein Log's target weight, or 78 kg until one is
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

## Lab page

**https://alirghase.github.io/Health/lab.html** is the Lab tab: every number in one place.

- **Trend:** the 7-day average weight, kg to go, the weekly pace (least squares over 28 days) and the date you'd
  reach your target at that pace, with a start-to-goal progress bar.
- **Today:** four rings (protein, calories, steps, supplements), then the four fundamentals over the last
  7 days as dots, with a hit rate. Today counts only once it's hit.
- **Supplements:** tap to tick (it keeps the time), grouped Morning, With food and Before bed, each with its streak.
  Edit the list in place. Starts with vitamin C, vitamin D, hair pill and magnesium.
- **Skin and hair:** a daily tick list. Face morning and night (cleanser, then moisturiser, SPF in the morning),
  exfoliating cleanser every 3 nights, shampoo every other day and any day you train, conditioner every wash.
  The gaps count from the last tick, so doing one early or late moves the next one. Due items say "today",
  the rest say which day they're next; the header counts what's due today.
- **Check-in:** energy, hunger, mood and soreness from 1 to 5, and glasses of water.
- **Last 7 days:** against the 7 before (on Sunday it's the Sunday review, Monday to Sunday), plus one thing to
  focus on: the fundamental you hit least.
- **What moves what:** comparisons such as calories after short nights, shown only with 4+ days on each side and a
  difference big enough to matter.
- **Charts:** weight, every tape measurement, protein, calories, steps, distance, flights, walking speed, each Train move's best set,
  energy and water, over 30 days, 90 days or everything. Touch a chart to read a day.
- **iPhone Health:** an Apple Shortcut sends steps, distance, flights, active energy and walking speed from the Health app (see
  [health-setup.html](health-setup.html)). It calls `health_sync` with a per-account sync key; only the key's
  SHA-256 is stored, and the function can only add Health rows to the key's own account. Weigh-ins from the app
  win over Health's on the same day.

Its tables (`health_days`, `health_sync_keys`, `lab_settings`, `lab_days`) are in [`supabase/setup.sql`](supabase/setup.sql) with
the rest.

## Saving

**Signed in** (email and password), the log is saved online in Supabase and shows up on any device
you sign in on. One account works on every tab. Row-level security means each account can only read and write its
own rows. The key in `index.html` is Supabase's publishable key, which is public by design. The first
sign-in on a browser moves any log saved there into the account; days already online win.

**Signed out**, the page still works, but the log is saved only in that browser's local storage,
and clearing the browser deletes it.

## Development

One `index.html`: plain HTML, CSS and JavaScript, no build step. `supabase-js` and the fonts load
from CDNs.

The tables (`protein_days`, one row per logged day, and `protein_profile`, one row per account, which
also holds age and steps a day for the burn estimate) and
their row rules are in [`supabase/setup.sql`](supabase/setup.sql), which builds every table on a fresh
Supabase project.
