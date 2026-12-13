/* score.js — the one place the app decides whether a day was won.
   Shared by Today (index.html) and Progress (lab.html), so the two can never disagree.
   Pure functions: no DOM, no Supabase. Dates are "YYYY-MM-DD" strings in local (UK) time.

   The rules (agreed 11 Dec 2026, see the Health Vault Plan note):
   - Five points a day: weigh-in, calories, protein, steps, training.
   - A day is WON at 4 of 5, and only if calories passed. Calories decide fat loss; nothing else can carry a day.
   - Missing data is a miss, never a free pass. Logging is the habit that predicts loss (Burke 2011).
   - Calories pass at 1,500–2,000 kcal logged. Under 1,500 reads as an unfinished log, not a heroic day.
   - Protein passes at 150 g (target 160 g; 150 is within the evidence and stops 159 g counting as a failure).
   - Training: on a planned day (Mon, Tue, Thu, Fri) a logged session; on other days the point is free.
   - Planned maintenance days (Christmas, New Year's Eve) raise the calorie cap to 2,800.
*/
(function (root) {
  const T = {
    protein: 160, proteinPass: 150,
    kcalMax: 2000, kcalMin: 1500, kcalMaintenance: 2800,
    steps: 10000,
    trainingDays: [1, 2, 4, 5],          // Mon, Tue, Thu, Fri (Date.getDay numbers)
    sessionsPerWeek: 4,
    winPoints: 4,
    // Body-weight numbers are not in this public file. They load from your private profile after sign-in
    // (plan.js -> setPlan). Until then they are null and the weight views show "–".
    start: { date: "2026-12-07", kg: null },
    milestoneKg: null, finalKg: null, floorKg: null,
    planRatePerWeek: 0.007,              // 0.7% of body weight a week (Garthe 2011, Helms 2014)
    maintenanceDays: ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-31"],
    checkpoints: [
      { date: "2027-02-07", label: "7 Feb", goals: "Push-ups 25 · Pull-ups 3 · 5k 30:00" },
      { date: "2027-04-04", label: "4 Apr", goals: "Push-ups 33 · Pull-ups 8 · Bench 65×5 · Squat 80×5 · Deadlift 110×5 · 5k 27:00" },
      { date: "2027-06-06", label: "6 Jun", goals: "Pull-ups 12 · Push-ups 40 · Bench 80×5 · Squat 110×5 · Deadlift 140×5 · 5k under 25:00" },
    ],
  };

  /* Benchmarks. cps = targets at the three checkpoints (7 Feb, 4 Apr, 6 Jun 2027). They are a starting line, not fixed:
     adaptGoals() moves them with what's actually logged (see there). Lifts count a set of 5+ reps with kg; 5 km is seconds. */
  T.checkDates = ["2027-02-07", "2027-04-04", "2027-06-06"];
  T.checkLabels = ["7 Feb", "4 Apr", "6 Jun"];
  T.goals = [
    { key: "pullups", name: "Pull-ups", kind: "reps", ids: ["pull-up", "weighted-pull-up", "test-pull-up"], cps: [3, 8, 12], unit: "strict reps" },
    { key: "pushups", name: "Push-ups", kind: "reps", ids: ["push-up", "max-push-ups", "test-push-up"], cps: [25, 33, 40], unit: "in one set" },
    { key: "bench", name: "Bench press", kind: "lift", ids: ["bench"], cps: [55, 65, 80], gym: true, gain: 20 },
    { key: "squat", name: "Squat", kind: "lift", ids: ["back-squat"], cps: [60, 80, 110], gym: true, gain: 40 },
    { key: "deadlift", name: "Deadlift", kind: "lift", ids: ["deadlift"], cps: [80, 110, 140], gym: true, gain: 45 },
    { key: "5k", name: "5 km", kind: "time", ids: ["parkrun", "test-5k", "run-5k"], cps: [1800, 1620, 1499] },
  ];

  // ---- dates ----
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };   // noon: safe across clock changes
  const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const today = () => ymd(new Date());
  const mondayOf = s => { const d = parse(s); return shift(s, -((d.getDay() + 6) % 7)); };
  const isTrainingDay = s => T.trainingDays.includes(parse(s).getDay());

  // ---- food (same maths as the Food tab: by-weight entries keep values per 100 g) ----
  const entryProtein = e => (Number(e.protein) || 0) * (e.per100 ? (Number(e.grams) || 0) / 100 : (Number(e.qty) || 1));
  function entryKcal(e, presets) {
    const k = e.kcal ?? (presets && presets.get(e.name));
    if (k == null || k === "") return null;
    return Number(k) * (e.per100 ? (Number(e.grams) || 0) / 100 : (Number(e.qty) || 1));
  }
  function food(entries, presets) {
    let protein = 0, kcal = 0, missing = 0;
    for (const e of entries || []) { protein += entryProtein(e); const k = entryKcal(e, presets); if (k == null) missing++; else kcal += k; }
    return { logged: (entries || []).length > 0, protein, kcal, missing };
  }

  /* One day's score.
     d = { date, entries, weight (number|null), steps (number|null), trained (bool) }
     now: the date string for "today" (pending items only exist today). */
  function scoreDay(d, now = today(), presets) {
    const isToday = d.date === now, f = food(d.entries, presets);
    const cap = T.maintenanceDays.includes(d.date) ? T.kcalMaintenance : T.kcalMax;
    const item = (key, label, hit, pendingOk, detail) => ({ key, label, detail, state: hit ? "hit" : (isToday && pendingOk) ? "pending" : "miss" });
    const items = [
      item("weigh", "Weigh-in", d.weight != null, true, d.weight != null ? `${d.weight.toFixed(1)} kg` : "not logged"),
      item("kcal", "Calories", f.logged && f.kcal >= T.kcalMin && f.kcal <= cap, f.kcal <= cap,
        !f.logged ? "no food logged" : `${Math.round(f.kcal).toLocaleString("en-GB")} / ${cap.toLocaleString("en-GB")}`),
      item("protein", "Protein", f.protein >= T.proteinPass, true, `${Math.round(f.protein)} / ${T.protein} g`),
      item("steps", "Steps", (d.steps || 0) >= T.steps, true, d.steps == null ? "not synced" : `${Math.round(d.steps).toLocaleString("en-GB")}`),
      isTrainingDay(d.date)
        ? item("train", "Training", !!d.trained, true, d.trained ? "done" : "planned today")
        : { key: "train", label: "Training", state: "hit", detail: d.trained ? "done (bonus)" : "rest day", free: true },
    ];
    // Over the cap is final even today: the calorie point can't come back.
    if (isToday && f.kcal > cap) items[1].state = "miss";
    const points = items.filter(i => i.state === "hit").length;
    const kcalOk = items[1].state === "hit";
    const won = points >= T.winPoints && kcalOk;
    const lost = !won && (!isToday || items[1].state === "miss");
    return { date: d.date, items, points, won, lost, open: isToday && !won && !lost, food: f, cap };
  }

  /* Streak of won days. One lost day is forgiven if the next day is won, at most once per Mon–Sun week
     (a repair, so one bad day doesn't trigger "what the hell" — Polivy & Herman 1985).
     results: map date -> scoreDay result. Today only adds to the streak once it's won; it never breaks it. */
  function streak(results, now = today()) {
    let n = 0, d = results[now] && results[now].won ? now : shift(now, -1);
    const repaired = new Set();
    for (let i = 0; i < 400; i++) {
      const r = results[d];
      if (r && r.won) { n++; d = shift(d, -1); continue; }
      const prev = results[shift(d, -1)], next = results[shift(d, 1)], wk = mondayOf(d);
      if (n > 0 && next && next.won && prev && prev.won && !repaired.has(wk)) { repaired.add(wk); d = shift(d, -1); continue; }
      break;
    }
    return n;
  }

  // ---- weight trend ----
  // Exponential moving average, adjusted for gaps between weigh-ins (alpha 0.15 per day).
  function trend(weighins) {   // weighins: [{date, kg}] any order
    const w = [...weighins].filter(x => x.kg > 0).sort((a, b) => a.date < b.date ? -1 : 1);
    if (!w.length) return [];
    let t = w[0].kg, last = w[0].date; const out = [{ date: last, kg: w[0].kg, trend: t }];
    for (const x of w.slice(1)) { const a = 1 - Math.pow(0.85, Math.max(1, daysBetween(last, x.date))); t += a * (x.kg - t); last = x.date; out.push({ date: x.date, kg: x.kg, trend: t }); }
    return out;
  }
  // Least-squares slope (kg/day) over the last `days` days of raw weigh-ins.
  function slope(weighins, now = today(), days = 21) {
    const pts = weighins.filter(x => x.kg > 0 && daysBetween(x.date, now) < days && daysBetween(x.date, now) >= 0).map(x => [-daysBetween(x.date, now), x.kg]);
    if (pts.length < 2) return null;
    const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
    const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0); if (!sxx) return null;
    return pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx;
  }
  const planKg = date => T.start.kg ? T.start.kg * Math.pow(1 - T.planRatePerWeek, daysBetween(T.start.date, date) / 7) : null;

  /* Where you land if you lose `rate` of your body weight every week from here (compounding, so the kg per week
     shrinks as you get lighter). fromKg should be the trend, not one morning: a single weigh-in swings ~0.6 kg.
     Returns { date, days, perWeek, kgAt(date) } or null without the numbers. Already at or under the goal: days 0. */
  function projection(fromKg, fromDate, goalKg, rate = T.planRatePerWeek) {
    fromKg = Number(fromKg); goalKg = Number(goalKg);
    if (!(fromKg > 0 && goalKg > 0 && rate > 0 && rate < 1) || !fromDate) return null;
    const days = fromKg <= goalKg ? 0 : Math.ceil(7 * Math.log(goalKg / fromKg) / Math.log(1 - rate));
    const kgAt = date => { const d = daysBetween(fromDate, date); return d <= 0 ? fromKg : Math.max(Math.min(goalKg, fromKg), fromKg * Math.pow(1 - rate, d / 7)); };
    return { date: shift(fromDate, days), days, perWeek: fromKg * rate, kgAt };
  }
  // Your weight plan, from your private profile (see plan.js). null clears it.
  function setPlan(p) {
    const num = v => (v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0) ? Number(v) : null;
    p = p || {};
    T.start.kg = num(p.startKg); T.milestoneKg = num(p.milestoneKg); T.finalKg = num(p.finalKg); T.floorKg = num(p.floorKg);
  }

  /* Where the weight stands against the plan line.
     Needs 10+ weigh-ins spread over 14+ days before it will judge pace: with fewer, noise (~0.6 kg a day) swamps the signal. */
  function status(weighins, now = today()) {
    const tr = trend(weighins);
    if (!tr.length) return { ready: false, count: 0, need: 10 };
    const cur = tr[tr.length - 1].trend, recent = weighins.filter(x => daysBetween(x.date, now) < 21 && daysBetween(x.date, now) >= 0);
    const span = recent.length ? daysBetween(recent.map(x => x.date).sort()[0], now) : 0;
    const plan = planKg(now), gap = plan != null ? cur - plan : null, goal = T.milestoneKg;
    const base = { trendKg: cur, planKg: plan, gap, toGo: goal != null ? Math.max(0, cur - goal) : null, count: recent.length, need: 10 };
    if (recent.length < 10 || span < 14) return { ...base, ready: false };
    const s = slope(weighins, now, 21), perWeek = -s * 7, pct = perWeek / cur;
    const eta = goal != null && perWeek > 0.05 ? shift(now, Math.round((cur - goal) / perWeek * 7)) : null;
    let state = "on track";
    if (gap > 0.75 || pct < 0.004) state = "behind";
    else if (pct > 0.011) state = "too fast";
    else if (gap < -0.75) state = "ahead";
    return { ...base, ready: true, perWeek, pct, eta, state };
  }

  // ---- benchmarks that follow progress ----
  // Raw workout rows ({date, entries: {id: [{reps|secs|cm, kg}]}}) to {date, sets: {id: [{n, kg}]}}, the Train tab's shape.
  const normRows = raw => (raw || []).map(r => ({ date: r.date, sets: Object.fromEntries(Object.entries(r.entries || {}).filter(([, v]) => Array.isArray(v))
    .map(([id, v]) => [id, v.map(x => ({ n: Number(x.reps ?? x.secs ?? x.cm) || 0, kg: x.kg != null ? Number(x.kg) : undefined }))])) }));
  // Each date's best for a goal: most reps, heaviest set of 5+, or fastest time.
  function goalSeries(g, rows) {
    const out = [];
    for (const r of rows) {
      let v = null;
      for (const id of g.ids) for (const x of (r.sets && r.sets[id]) || []) {
        const val = g.kind === "lift" ? (x.n >= 5 && x.kg ? x.kg : null) : x.n > 0 ? x.n : null;
        if (val == null) continue;
        v = v == null ? val : g.kind === "time" ? Math.min(v, val) : Math.max(v, val);
      }
      if (v != null) out.push({ date: r.date, v });
    }
    return out.sort((a, b) => a.date < b.date ? -1 : 1);
  }
  const r25 = x => Math.round(x / 2.5) * 2.5;
  /* Targets that move with you. Two rules, both from the training review (11 Dec 2026):
     1. Lifts recalibrate once, from your real start. Two weeks after your first logged set of 5, the best set of 5 in
        those two weeks is your baseline. June = baseline + gain (bench +20, squat +40, deadlift +45 kg), kept within
        10 kg below and 20 kg above the original goal. Earlier checkpoints sit on the straight line from baseline to June.
        Bench 80 stays if the baseline is 60 kg or more; at 55 it becomes 75.
     2. Beat a checkpoint and the later ones rise by the same margin (reps, kg, or seconds faster). Miss one and the
        target stays: the gap shows as "behind" rather than quietly shrinking. */
  function adaptGoals(rows, now = today()) {
    const D = T.checkDates;
    return T.goals.map(g => {
      const ser = goalSeries(g, rows), cps = [...g.cps], why = [];
      const best = upTo => { const v = ser.filter(x => x.date <= upTo).map(x => x.v); return v.length ? (g.kind === "time" ? Math.min(...v) : Math.max(...v)) : null; };
      if (g.kind === "lift" && ser.length) {
        const d0 = ser[0].date, end = shift(d0, 13);
        if (now > end) {
          const base = Math.max(...ser.filter(x => x.date <= end).map(x => x.v));
          const june = Math.min(g.cps[2] + 20, Math.max(g.cps[2] - 10, r25(base + g.gain)));
          for (let i = 0; i < 3; i++) if (D[i] > end) cps[i] = i === 2 ? june : r25(base + (june - base) * daysBetween(end, D[i]) / Math.max(1, daysBetween(end, D[2])));
          if (june !== g.cps[2]) why.push(`June target ${june > g.cps[2] ? "raised" : "set"} to ${june} kg from your start of ${base} kg × 5`);
        }
      }
      for (let i = 0; i < 2; i++) {
        if (now <= D[i]) break;
        const b = best(D[i]); if (b == null) continue;
        const surplus = g.kind === "time" ? cps[i] - b : b - cps[i];
        if (surplus > 0) {
          for (let j = i + 1; j < 3; j++) cps[j] = g.kind === "time" ? cps[j] - surplus : g.kind === "lift" ? r25(cps[j] + surplus) : cps[j] + surplus;
          why.push(`beat the ${T.checkLabels[i]} target by ${g.kind === "time" ? Math.round(surplus) + " s" : surplus + (g.kind === "lift" ? " kg" : "")}, so later targets went up`);
        }
      }
      const ci = D.findIndex(d => d >= now), next = ci < 0 ? 2 : ci;
      const nowBest = ser.length ? (g.kind === "time" ? Math.min(...ser.map(x => x.v)) : Math.max(...ser.map(x => x.v))) : null;
      return { ...g, orig: g.cps, cps, why, series: ser, best: nowBest, next };
    });
  }
  // ---- runs (Strava -> Apple Health -> Send to Lab, or typed in on Progress) ----
  /* A run's 5 km time: only runs of 5 km or more count (4.95 allows for GPS), at the run's average pace.
     On a longer run that overstates the 5 km time a little, so it never flatters you. */
  function run5k(r) {
    const km = Number(r && r.distance_km), s = Number(r && r.duration_s);
    if (!(km >= 4.95) || !(s > 0)) return null;
    return Math.round(s * 5 / km);
  }
  // Runs as Train-shaped rows, so the 5 km benchmark counts them ("run-5k" is in the 5 km goal's ids).
  const runRows = runs => (runs || []).map(r => ({ date: r.date, t: run5k(r) })).filter(x => x.t)
    .map(x => ({ date: x.date, sets: { "run-5k": [{ n: x.t }] } }));
  const mmss = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`; };
  const pace = r => mmss(Number(r.duration_s) / Number(r.distance_km));   // per km

  // 1499 s is how "under 25:00" is stored.
  const fmtGoal = (g, v) => g.kind === "time" ? (v === 1499 ? "under 25:00" : `${Math.floor(v / 60)}:${pad(Math.round(v % 60))}`) : g.kind === "lift" ? `${v}×5` : String(v);

  root.Score = { run5k, runRows, mmss, pace, normRows, goalSeries, adaptGoals, fmtGoal, T, ymd, parse, shift, daysBetween, today, mondayOf, isTrainingDay, food, entryKcal, entryProtein, scoreDay, streak, trend, slope, planKg, projection, setPlan, status };
})(typeof window !== "undefined" ? window : globalThis);
