# Health

Log protein and calories by meal through the day, against a protein target set from your target
weight and an estimate of what you burn.

Live at **https://alirghase.github.io/Health/**. It's the Food tab of one app, **Health**: the tabs at
the bottom move between Food, [Weight](weight.html), [Train](train.html) and [Lab](lab.html),
and one home-screen icon (`manifest.webmanifest`, scoped to the whole site) opens all three. Same account everywhere.

## How it works

- **Target:** target weight × grams per kg (1.6–2.2, default 1.8). Protein is set from the weight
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
  salmon range from each raw label at an 80% cooked yield (hot smoked and kiln roasted as labelled).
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
  count as missed. Signed in, it adds your Gym Plan sessions from the same 28 days (same account), with each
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

**https://alirghase.github.io/Health/train.html** is the Train tab: eight bodyweight moves (push-ups, squats,
reverse lunges, glute bridges, plank, side plank, superman hold, wall sit), three sets of each on Monday,
Wednesday and Friday. Type each set's reps, or time the holds with the play button (it fills the next empty set).
Each move shows last time's sets and the total to beat (+1 rep or +5 s).

- **Harder versions:** once your best set passes a line (25 reps for push-ups, squats and bridges, 20 for lunges,
  90 s plank, 60 s side plank, 120 s wall sit), the move offers its harder version: feet-up push-ups, Bulgarian split
  squats, Cossack squats, single-leg bridges, hollow hold, side plank with the leg raised, single-leg wall sit. Tap a
  move to switch either way. Each version keeps its own history.
- **Detail:** tap a move's drawing or name for its positions, your level (Beginner to Advanced, from your best single
  set) and a line of your best set each session. Push-ups and squats use Strength Level's standards for a 90 kg man,
  the plank Topend Sports' plank test, and the rest this plan's own targets.

Signed in, a workout is one row in Gym Plan's `workouts` table with session `max`, one list of sets per version
(`{ "push-up": [{ reps }, { reps }, { reps }], "plank": [{ secs }, …], … }`). Older one-set rows read as one-set
sessions. Your best plain push-ups and squats from the old ladder plan count as the first target. The old plan and
its history are still at `/gym-plan/`.

## Lab page

**https://alirghase.github.io/Health/lab.html** is the Lab tab: every number in one place.

- **Trend:** the 7-day average weight, kg to go, the weekly pace (least squares over 28 days) and the date you'd
  reach your target at that pace, with a start-to-goal progress bar.
- **Today:** five rings (protein, calories, steps, sleep, supplements), then the five fundamentals over the last
  7 days as dots, with a hit rate. Today counts only once it's hit.
- **Supplements:** tap to tick (it keeps the time), grouped Morning, With food and Before bed, each with its streak.
  Edit the list in place. Starts with vitamin C, vitamin D, hair pill and magnesium.
- **Check-in:** energy, hunger, mood and soreness from 1 to 5, and glasses of water.
- **Last 7 days:** against the 7 before (on Sunday it's the Sunday review, Monday to Sunday), plus one thing to
  focus on: the fundamental you hit least.
- **What moves what:** comparisons such as calories after short nights, shown only with 4+ days on each side and a
  difference big enough to matter.
- **Charts:** weight, every tape measurement, protein, calories, steps, sleep, each Train move's best set,
  energy and water, over 30 days, 90 days or everything. Touch a chart to read a day.
- **iPhone Health:** an Apple Shortcut sends steps, sleep and weight from the Health app (see
  [health-setup.html](health-setup.html)). It calls `health_sync` with a per-account sync key; only the key's
  SHA-256 is stored, and the function can only add Health rows to the key's own account. Weigh-ins from the app
  win over Health's on the same day.

Its tables (`health_days`, `health_sync_keys`, `lab_settings`, `lab_days`) live with the other migrations in
Gym Plan.

## Saving

**Signed in** (email and password), the log is saved online in Supabase and shows up on any device
you sign in on. It shares the [Gym Plan](https://github.com/alirghase/gym-plan) Supabase project, so
one account works for both apps. Row-level security means each account can only read and write its
own rows. The key in `index.html` is Supabase's publishable key, which is public by design. The first
sign-in on a browser moves any log saved there into the account; days already online win.

**Signed out**, the page still works, but the log is saved only in that browser's local storage,
and clearing the browser deletes it.

## Development

One `index.html`: plain HTML, CSS and JavaScript, no build step. `supabase-js` and the fonts load
from CDNs.

The tables (`protein_days`, one row per logged day, and `protein_profile`, one row per account, which
also holds age and steps a day for the burn estimate) and
their row rules live with the Gym Plan project, in
[`gym-plan/supabase/migrations`](https://github.com/alirghase/gym-plan/tree/main/supabase/migrations).
