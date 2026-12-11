# Health

Log protein and calories by meal through the day, against a protein target set from your target
weight and an estimate of what you burn.

Live at **https://alirghase.github.io/Health/**. It's the Food tab of one app, **Health**: the tabs at
the bottom move between Food, [Weight](weight.html), [Train](train.html) and [Progress](lab.html),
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

**https://alirghase.github.io/Health/train.html** is the Train tab: a six-month program, four sessions a week (Day A
to D, in order, on any four days), in two phases. Pick the phase at the top; the app shows the next session.

- **Phase 1, Home** (no gym, a doorway pull-up bar): A push & legs, B pull & hinge, C run & mobility, D full body.
- **Phase 2, Gym:** A squat, B bench & pull, C run & mobility, D deadlift & upper.
- **Logging:** each move shows sets × rep range and rest. Type each set (and the kg for weighted moves); the faint
  numbers are today's aim. Typing a set starts the rest timer. Holds have a stopwatch. Tap a move for how to do it,
  its levels (easiest first) and its line.
- **Progression:** bodyweight moves add a rep (or 5 s) a set up to the top of the range, then offer the next level.
  Weighted moves add their step (2.5 kg upper, 5 kg squat and deadlift) after every rep of every set, and drop 10%
  after missing twice at one weight. Every sixth gym week is a deload (two sets).
- **Test day:** every four weeks: max push-ups, max pull-ups, dead hang, deep squat hold, toe touch and a 5 km.
- **Benchmarks to June:** your best against checkpoints for 7 Feb, 4 Apr and 6 Jun 2027 (pull-ups 3/7/12,
  push-ups 25/33/40, bench 55/65/80 kg × 5, squat 60/80/110, deadlift 80/110/140, 5 km 30:00/27:00/under 25:00,
  deep squat 20/40/60 s, toe touch 10/5/0 cm).

Signed in, a session is one row in the `workouts` table: id `date_session` (sessions `home-a` … `gym-d`, `test`),
entries `{ "versionId": [{ reps } or { secs } or { cm }, plus kg when weighted], … }`. Rows from the old three-day plan
(session `max`) still count as history for the same moves. Signed out, rows are kept in local storage (`train:v2`).

## Progress page

**https://alirghase.github.io/Health/lab.html** is the Progress tab: the week and the trend. Today
([index.html](index.html)) owns the daily checklist, next action, warnings and weigh-in. Every score, streak,
trend and target comes from [`score.js`](score.js), so Progress and Today never disagree.

- **This week:** won days Monday to Sunday (a day is won at 4 of 5 points with calories passed; unlogged is a
  miss). Finished week: 7 = A, 6 = PASS, 5 = SHORT, 4 or fewer = MISS; while it's running, "x won, y lost, z to
  play". Then the streak of won days and last week's grade.
- **Last week:** the Sunday review. The last finished Mon–Sun week against the one before: trend weight, waist,
  average calories and days in 1,500–2,000, protein days (150 g+), average steps and 10k days, sessions out of 4
  (any Train row on a date counts) and won days.
- **Trend to 78 kg:** the EMA trend, the plan line (0.7% of body weight a week from 90.5 kg on 7 Dec), kg to the
  78 kg milestone, pace in % body weight a week and the ETA, once there are 10 weigh-ins over 14 days. Until then
  it says how many it has. A progress bar from 90.5 to 78 kg.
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
  over 36 hours old a red note says so: set an iPhone automation to run the Shortcut daily at 21:00.

The check-in, "What moves what", the rings and the distance, flights, speed, energy and water charts are gone
from the page; their data stays in the database.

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
