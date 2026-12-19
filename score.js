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
    body: {},                            // measurement targets, also from your private profile
    ideal: {},                           // the long-term end state per measure, after June (also private)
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
    const away = travelWeek(d.date);
    const cap = !away && T.maintenanceDays.includes(d.date) ? T.kcalMaintenance : T.kcalMax;
    const item = (key, label, hit, pendingOk, detail) => ({ key, label, detail, state: hit ? "hit" : (isToday && pendingOk) ? "pending" : "miss" });
    const items = [
      weighPaused(d.date) && d.weight == null
        ? { key: "weigh", label: "Weigh-in", state: "hit", detail: "paused · travel", free: true }
        : item("weigh", "Weigh-in", d.weight != null, true, d.weight != null ? `${d.weight.toFixed(1)} kg` : "not logged"),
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
  /* Weekly benchmarks: what the scale should read each Monday to stay on the 0.7%-a-week plan, down to the goal.
     Fixed targets from your start weight and start Monday (T.start), so they don't drift with a bad week. Without a
     start weight they come from the trend instead (fromKg, today). The last row is the day the goal is reached.
     For each week that has weigh-ins (Mon–Sun), `actual` is their average and `diff` is that average minus the plan on
     those same days, so a week with only a Thursday weigh-in is judged against Thursday's plan, not Monday's.
     A weekly average is good to ~±0.3 kg, so within 0.5 kg either way counts as on track. */
  function weeklyTargets(weighins, goalKg = T.milestoneKg, fromKg = null, now = today()) {
    goalKg = Number(goalKg);
    const startKg = T.start.kg || Number(fromKg), startDate = T.start.kg ? T.start.date : mondayOf(now);
    const p = projection(startKg, startDate, goalKg);
    if (!p || p.days === 0) return [];
    const rows = [];
    for (let d = mondayOf(startDate); d < p.date; d = shift(d, 7)) if (d >= startDate) rows.push({ date: d, kg: p.kgAt(d) });
    rows.push({ date: p.date, kg: goalKg, goal: true });
    const w = (weighins || []).filter(x => x.kg > 0);
    for (const r of rows) {
      if (r.goal) continue;
      const end = shift(r.date, 6), wk = w.filter(x => x.date >= r.date && x.date <= end);
      r.past = r.date <= now;
      if (!wk.length) continue;
      const avg = wk.reduce((s, x) => s + Number(x.kg), 0) / wk.length, plan = wk.reduce((s, x) => s + p.kgAt(x.date), 0) / wk.length;
      r.actual = { kg: avg, n: wk.length };
      r.diff = avg - plan;
      r.state = r.diff > 0.5 ? "behind" : r.diff < -0.5 ? "ahead" : "on track";
    }
    return rows;
  }
  // Your weight plan, from your private profile (see plan.js). null clears it.
  function travelWeek(date) {
    if (!T.travelStart) return 0;
    const day = daysBetween(T.travelStart, date);
    return day >= 0 && day < 28 ? Math.floor(day / 7) + 1 : 0;
  }
  function weighPaused(date) {
    return !!travelWeek(date) && date < T.weighResume;
  }
  function setPlan(p) {
    const num = v => (v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0) ? Number(v) : null;
    p = p || {};
    T.travelStart = /^\d{4}-\d{2}-\d{2}$/.test(p.travelStart) && parse(p.travelStart).getDay() === 1 ? p.travelStart : null;
    T.weighResume = T.travelStart && /^\d{4}-\d{2}-\d{2}$/.test(p.weighResume)
      && p.weighResume >= T.travelStart && p.weighResume <= shift(T.travelStart, 28)
      ? p.weighResume : T.travelStart && shift(T.travelStart, 28);
    T.start.kg = num(p.startKg); T.milestoneKg = num(p.milestoneKg); T.finalKg = num(p.finalKg); T.floorKg = num(p.floorKg);
    // Body-measurement targets at the three checkpoints, e.g. { waist: [91, 87, 81], ... }. Private, like the weights.
    T.body = {};
    for (const [k, v] of Object.entries(p.body && typeof p.body === "object" ? p.body : {}))
      if (BODY.some(m => m.id === k) && Array.isArray(v) && v.length === 3 && v.every(x => num(x) != null)) T.body[k] = v.map(Number);
    T.ideal = {};
    for (const [k, v] of Object.entries(p.ideal && typeof p.ideal === "object" ? p.ideal : {}))
      if (BODY.some(m => m.id === k) && num(v) != null) T.ideal[k] = Number(v);
  }

  /* ---- body-measurement benchmarks ----
     dir -1 / 1: lower / higher is the goal, judged against a straight line from your first reading to the next checkpoint.
     floor: muscle to hold while the waist drops: fine as long as you're at or above it.
     tol is the noise of one reading: a tape is good to about 1 cm, a smart scale swings a few points with water. */
  const BODY = [
    { id: "waist", name: "Waist", unit: "cm", dir: -1, tol: 1, dp: 1 },
    { id: "navy", name: "Body fat, tape", unit: "%", dir: -1, tol: 1.5, dp: 1, derived: true },
    { id: "fat", name: "Body fat, scale", unit: "%", dir: -1, tol: 2, dp: 1 },
    { id: "whtr", name: "Waist ÷ height", unit: "", dir: -1, tol: 0.006, dp: 2, derived: true },
    { id: "sw", name: "Shoulders ÷ waist", unit: "", dir: 1, tol: 0.01, dp: 2, derived: true },
    { id: "cw", name: "Chest ÷ waist", unit: "", dir: 1, tol: 0.01, dp: 2, derived: true },
    { id: "shoulders", floor: true, name: "Shoulders", unit: "cm", dir: 1, tol: 1, dp: 1 },
    { id: "chest", floor: true, name: "Chest", unit: "cm", dir: 1, tol: 1, dp: 1 },
    { id: "arm", floor: true, name: "Arm, flexed", unit: "cm", dir: 1, tol: 0.5, dp: 1 },
    { id: "thigh", floor: true, name: "Thigh", unit: "cm", dir: 1, tol: 1, dp: 1 },
    { id: "neck", floor: true, name: "Neck", unit: "cm", dir: 1, tol: 0.5, dp: 1 },
  ];
  // US Navy tape method for men, in cm (same as the Food tab): usually within 3–4 points of a body scan.
  function navyBodyFat(waist, neck, height) {
    if (!(waist > neck && neck > 0 && height > 0)) return null;
    const bf = 495 / (1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(height)) - 450;
    return bf > 2 && bf < 60 ? bf : null;
  }
  // body: {date: {waist, neck, ...}}. Derived measures need their parts measured on the same day.
  function bodyBenchmarks(body, heightCm, now = today()) {
    const h = Number(heightCm) > 0 ? Number(heightCm) : null, D = T.checkDates;
    const dates = Object.keys(body || {}).filter(d => d <= now).sort();
    const val = (m, b) => {
      const x = k => Number(b[k]) > 0 ? Number(b[k]) : null;
      if (m.id === "navy") return navyBodyFat(x("waist"), x("neck"), h);
      if (m.id === "whtr") return x("waist") && h ? x("waist") / h : null;
      if (m.id === "cw") return x("waist") && x("chest") ? x("chest") / x("waist") : null;
      if (m.id === "sw") return x("waist") && x("shoulders") ? x("shoulders") / x("waist") : null;
      return x(m.id);
    };
    // A measure shows if it has checkpoint targets, an ideal, or both. Ideal-only rows get no verdict.
    return BODY.filter(m => T.body[m.id] || T.ideal[m.id] != null).map(m => {
      const ser = dates.map(d => ({ date: d, v: val(m, body[d]) })).filter(x => x.v != null);
      const cps = T.body[m.id] || null, ci = D.findIndex(d => d >= now), next = ci < 0 ? 2 : ci;
      const out = { ...m, cps, ideal: T.ideal[m.id] ?? null, series: ser, next, first: ser[0] || null, last: ser.at(-1) || null, count: ser.length, state: null };
      if (!out.last || !cps) return out;
      // Where you should be on the day of your last reading.
      let aim;
      if (m.floor) aim = cps[next];
      else {
        const prevDate = next > 0 ? D[next - 1] : null, from = prevDate && out.first.date < prevDate ? { date: prevDate, v: cps[next - 1] } : out.first;
        const span = daysBetween(from.date, D[next]);
        aim = span > 0 ? from.v + (cps[next] - from.v) * Math.min(1, Math.max(0, daysBetween(from.date, out.last.date) / span)) : cps[next];
      }
      out.aim = aim;
      out.diff = out.last.v - aim;
      const off = out.diff * m.dir;   // > 0 is the good side
      out.state = off < -m.tol ? "behind" : !m.floor && off > m.tol ? "ahead" : "on track";
      out.met = m.dir < 0 ? out.last.v <= cps[next] : out.last.v >= cps[next];
      return out;
    });
  }

  /* Where the weight stands against the plan line.
     Needs 10+ weigh-ins spread over 14+ days before it will judge pace: with fewer, noise (~0.6 kg a day) swamps the signal. */
  function status(weighins, now = today()) {
    const tr = trend(weighins);
    if (!tr.length) return { ready: false, count: 0, need: 10 };
    const cur = tr[tr.length - 1].trend, recent = weighins.filter(x => daysBetween(x.date, now) < 21 && daysBetween(x.date, now) >= 0);
    const span = recent.length ? daysBetween(recent.map(x => x.date).sort()[0], now) : 0;
    const plan = planKg(now), gap = plan != null ? cur - plan : null, goal = T.milestoneKg;
    // readyOn: the first day pace can be judged if you weigh in every day from now.
    const readyOn = [recent.length ? shift(recent.map(x => x.date).sort()[0], 14) : shift(now, 14), shift(now, Math.max(0, 10 - recent.length))].sort()[1];
    const base = { trendKg: cur, planKg: plan, gap, toGo: goal != null ? Math.max(0, cur - goal) : null, count: recent.length, need: 10, span, readyOn };
    if (recent.length < 10 || span < 14) return { ...base, ready: false };
    const s = slope(weighins, now, 21), perWeek = -s * 7, pct = perWeek / cur;
    const eta = goal != null && perWeek > 0.05 ? shift(now, Math.round((cur - goal) / perWeek * 7)) : null;
    let state = "on track";
    if (gap > 0.75 || pct < 0.004) state = "behind";
    else if (pct > 0.011) state = "too fast";
    else if (gap < -0.75) state = "ahead";
    return { ...base, ready: true, perWeek, pct, eta, state };
  }

  /* ---- the coach's calls: what to change this week, in plain words ----
     Three short calls on Progress, each from data the app already has:
     pace     Weekly averages against the plan (weeklyTargets rows). The training plan's rule: more than 0.3 kg ahead of
              plan two weeks running, or losing over 1% a week, means eat 250 kcal more on lifting days so the cut doesn't
              eat muscle. Two weeks behind means tighten logging, then trim. The first 14 days of a cut drop water and
              glycogen, so being ahead then is expected and changes nothing.
     focus    Last full week's habits (days hit), and the one furthest off: protein and lifting first, because those
              are what keep muscle on a diet.
     strength Best set per move in the last 14 days against the 14 before (sessions = [{date, sets:{id:[{n,kg}] or [n]}, kg?:{id:kg}}]).
              Holding or gaining strength while the scale drops is the best sign the loss is fat.
     inp = { weeks, status, last:{kcalHit,proteinHit,stepsHit,sessions,kcal,logged}, sessions, now } */
  const C = { aheadKg: 0.3, fastPct: 0.01, early: 14, addKcal: 250 };
  T.coach = C;
  function strengthTrend(sessions, now = today()) {
    const best = (from, to) => {
      const out = {};
      for (const r of sessions || []) {
        const d = daysBetween(r.date, now);
        if (d < from || d >= to) continue;
        for (const [id, sets] of Object.entries(r.sets || {})) for (const x of sets || []) {
          // A set is {n, kg} (Train) or a bare rep count with the session's kg per move in r.kg (Progress).
          const n = Number(x && typeof x === "object" ? x.n : x), kg = Number((x && typeof x === "object" && x.kg) || (r.kg && r.kg[id]) || 0);
          if (!(n > 0)) continue;
          // Weighted: estimated 1-rep max (Epley); bodyweight: reps (or seconds).
          const v = kg > 0 ? kg * (1 + Math.min(n, 15) / 30) : n;
          if (!(id in out) || v > out[id]) out[id] = v;
        }
      }
      return out;
    };
    const a = best(0, 14), b = best(14, 28), up = [], down = [], same = [];
    const timed = new Set((sessions || []).flatMap(r => r.timed || []));   // Progress marks moves logged in seconds
    for (const id of Object.keys(a)) {
      if (!(id in b) || timed.has(id) || /^run-|plank|hold|hang/.test(id)) continue;   // time moves: lower or higher can both be good, leave them out
      const ch = (a[id] - b[id]) / b[id];
      (ch > 0.02 ? up : ch < -0.05 ? down : same).push(id);
    }
    return { up, down, same, compared: up.length + down.length + same.length };
  }
  function coach({ weeks = [], status: st = {}, last = null, sessions = [], now = today() } = {}) {
    const calls = [], kg = v => (Math.round(Math.abs(v) * 10) / 10).toFixed(1);
    const sinceStart = T.start.kg ? daysBetween(T.start.date, now) : 99;
    const done = weeks.filter(r => !r.goal && r.actual && shift(r.date, 6) < now), w1 = done.at(-1), w2 = done.at(-2);
    const lifting = "Mon, Tue, Thu and Fri";
    if (w1) {
      const fast = st.ready && st.pct > C.fastPct, ahead2 = w2 && w1.diff < -C.aheadKg && w2.diff < -C.aheadKg;
      if (sinceStart < C.early && w1.diff < 0)
        calls.push({ key: "pace", tone: "good", head: `Ahead of plan by ${kg(w1.diff)} kg`, text: `Expected in the first two weeks: that's mostly water and glycogen. Don't add food yet; this is judged properly from ${parse(shift(T.start.date, C.early)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}.` });
      else if (fast || ahead2)
        calls.push({ key: "pace", tone: "warn", head: fast ? `Losing ${(st.pct * 100).toFixed(1)}% a week: too fast` : `Ahead of plan two weeks running`,
          text: `Eat ${C.addKcal} kcal more on lifting days (${lifting}), ideally as carbs before or after training. Faster than ~1% a week costs muscle, and chest is the priority.` });
      else if (w2 && w1.state === "behind" && w2.state === "behind")
        calls.push({ key: "pace", tone: "warn", head: `Behind plan two weeks running (+${kg(w1.diff)} kg)`, text: "First, log every bite for a week, oils and drinks too. If it's still behind next Monday, trim 150 kcal a day or add 2,000 steps." });
      else if (w1.state === "behind")
        calls.push({ key: "pace", tone: "info", head: `Last week ${kg(w1.diff)} kg behind plan`, text: "One week is noise (salt, sleep, a late meal). Hold course and check again next Monday." });
      else
        calls.push({ key: "pace", tone: "good", head: w1.diff < -0.05 ? `On plan, ${kg(w1.diff)} kg ahead` : w1.diff > 0.05 ? `On plan, ${kg(w1.diff)} kg over the line` : "Exactly on plan", text: "Change nothing. Same food, same steps, same sessions." });
    }
    if (last) {
      const per = T.sessionsPerWeek, low = (T.kcalMin || 0);
      const habits = [
        { key: "protein", n: last.proteinHit, of: 7, text: `Protein ${T.proteinPass} g+ on ${last.proteinHit} of 7 days. It's the biggest lever for keeping muscle on a cut: get 40 g at breakfast so dinner isn't catching up.` },
        { key: "sessions", n: last.sessions, of: per, text: `${last.sessions} of ${per} lifting sessions. Lifting is what tells your body to keep muscle while you diet. Lay your kit out the night before.` },
        { key: "kcal", n: last.kcalHit, of: 7, text: `Calories inside ${low.toLocaleString("en-GB")}–${T.kcalMax.toLocaleString("en-GB")} on ${last.kcalHit} of 7 days. ` +
          (last.kcal > T.kcalMax ? `Average ${Math.round(last.kcal).toLocaleString("en-GB")}: plan dinner at lunchtime so the evening fits.` : (last.logged ?? 7) < 7 ? `${7 - last.logged} day${7 - last.logged === 1 ? "" : "s"} not logged: those count as misses.` : last.kcal != null && last.kcal < low ? `Average ${Math.round(last.kcal).toLocaleString("en-GB")}, under the floor: eat at least ${low.toLocaleString("en-GB")}, or you'll lose muscle and stall.` : "Plan dinner at lunchtime so no single day runs over.") },
        { key: "steps", n: last.stepsHit, of: 7, text: `10k steps on ${last.stepsHit} of 7 days. A 20-minute walk after lunch is about 2,500 steps.` },
      ];
      const miss = habits.filter(h => h.n < h.of - (h.of === 7 ? 1 : 0));   // 6 of 7 is fine; every session counts
      if (!miss.length) calls.push({ key: "focus", tone: "good", head: "Every habit held last week", text: "Protein, calories, steps and sessions all on target. Keep the same routine." });
      else { const h = miss.reduce((a, b) => b.n / b.of < a.n / a.of ? b : a); calls.push({ key: "focus", tone: "warn", head: `This week's focus: ${{ protein: "protein", sessions: "lifting", kcal: "calories", steps: "steps" }[h.key]}`, text: h.text }); }
    }
    const s = strengthTrend(sessions, now);
    if (s.compared >= 2) {
      if (s.down.length > s.up.length)
        calls.push({ key: "strength", tone: "warn", head: `Strength down on ${s.down.length} of ${s.compared} moves`, text: `Compared with the 2 weeks before. On a cut that's the first sign of losing muscle: sleep 7 h+, keep protein at ${T.protein} g, and eat ${C.addKcal} kcal more on lifting days.` });
      else
        calls.push({ key: "strength", tone: "good", head: s.up.length ? `Stronger on ${s.up.length} of ${s.compared} moves` : `Strength held on ${s.compared} moves`, text: "Compared with the 2 weeks before. Holding strength while the scale drops means the loss is fat, not muscle." });
    }
    return calls;
  }

  // ---- maintenance calories (what you'd eat to hold your weight) ----
  /* Two estimates, blended as your own data builds up:
     1. Formula, from day one. Mifflin–St Jeor resting burn (men) × 1.2 for a desk day, which already covers ~5,000 steps;
        plus walking beyond that (0.5 kcal per kg per km, stride 41.5% of height) at your real average steps; plus
        ~200 kcal for each logged strength session, spread over the week. Typically within ±300 kcal of the truth.
     2. Adaptive, from your own numbers: average calories logged + the weight you lost × 7,700 kcal a kg
        (a least-squares line through the weigh-ins, so one salty morning doesn't swing it). It is what MacroFactor-style
        apps do. It ignores the first 14 days of the plan, when glycogen and water drop and would inflate it by ~800 kcal,
        and needs 10+ weigh-ins spread over 14+ days with food logged on 80% of the days.
     The adaptive number's share grows from a third at 14 days of data to all of it at 28. A result more than 1,000 kcal
     from the formula is treated as a logging gap, not a metabolism, and left out.
     inp = { weighins:[{date,kg}], intake:{date:kcal} (logged days only), steps:{date:n}, sessions:[date], heightCm, age, now } */
  const M = { session: 200, kcalPerKg: 7700, skipDays: 14, minDays: 14, fullDays: 28, minWeighins: 10, logged: 0.8, maxGap: 1000 };
  T.maintenance = M;
  function maintenance(inp) {
    const now = inp.now || today(), end = shift(now, -1), r10 = n => Math.round(n / 10) * 10;
    const tr = trend(inp.weighins || []), h = Number(inp.heightCm), age = Number(inp.age);
    if (!tr.length || !(h > 0) || !(age > 0)) return null;
    const kg = tr[tr.length - 1].trend;
    const last = (n, map) => Array.from({ length: n }, (_, i) => shift(end, -i)).filter(d => map && map[d] != null && Number(map[d]) > 0).map(d => Number(map[d]));
    const st = last(14, inp.steps), steps = st.length ? st.reduce((a, b) => a + b, 0) / st.length : T.steps;
    const since = shift(end, -13), perWeek = new Set((inp.sessions || []).filter(d => d >= since && d <= end)).size / 2;
    const rest = 10 * kg + 6.25 * h - 5 * age + 5;
    const parts = { rest: r10(rest), desk: r10(rest * 0.2), walk: r10(0.5 * kg * Math.max(0, steps - 5000) * h * 0.415 / 100000), train: r10(perWeek * M.session / 7) };
    const formula = parts.rest + parts.desk + parts.walk + parts.train;

    // Adaptive: the window ends yesterday (today isn't over) and starts 28 days back, or 14 days into the plan if later.
    const skip = shift(T.start.date, M.skipDays), back = shift(end, 1 - M.fullDays), from = back > skip ? back : skip;
    const days = from <= end ? daysBetween(from, end) + 1 : 0;
    const ws = (inp.weighins || []).filter(x => x.kg > 0 && x.date >= from && x.date <= end);
    const span = ws.length ? daysBetween(ws.map(x => x.date).sort()[0], end) : 0;
    const eatenDays = Array.from({ length: days }, (_, i) => shift(from, i)).filter(d => inp.intake && Number(inp.intake[d]) > 0);
    const data = { days, weighins: ws.length, span, logged: eatenDays.length };
    let adaptive = null, why = null;
    if (days < M.minDays || ws.length < M.minWeighins || span < M.minDays - 1) why = "data";
    else if (eatenDays.length < M.logged * days) why = "logging";
    else {
      const s = slope(ws, shift(end, 1), days);
      const eaten = eatenDays.reduce((a, d) => a + Number(inp.intake[d]), 0) / eatenDays.length;
      const est = eaten - s * M.kcalPerKg;
      if (s == null) why = "data";
      else if (Math.abs(est - formula) > M.maxGap) why = "noise";
      else adaptive = { kcal: r10(est), eaten, perWeek: s * 7 };
    }
    const share = adaptive ? Math.min(1, (days - 7) / (M.fullDays - 7)) : 0;
    const kcal = r10(share * (adaptive ? adaptive.kcal : 0) + (1 - share) * formula);
    const confidence = !adaptive ? "rough" : share < 1 ? "medium" : "good";
    const range = !adaptive ? 300 : share < 1 ? 200 : 120;
    // Calories that lose the plan's rate (0.7% of body weight a week) at this maintenance.
    const forPlan = r10(kcal - kg * T.planRatePerWeek * M.kcalPerKg / 7);
    // The first day the adaptive number can start (14 clean days after the plan's first two weeks), if that's still ahead.
    const first = shift(skip, M.minDays);
    const readyOn = !adaptive && first > now ? first : null;
    return { kcal, range, confidence, share, formula, parts, steps: Math.round(steps), stepDays: st.length, sessionsPerWeek: perWeek, kg, adaptive, why, data, forPlan, readyOn };
  }
  // What a calorie number does against a maintenance: kcal a day under it and the kg a week that buys.
  function deficit(maint, eat) {
    if (!(maint > 0) || !(eat > 0)) return null;
    const d = maint - eat;
    return { kcal: Math.round(d), kgPerWeek: d * 7 / M.kcalPerKg };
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
  /* A run's 5 km time: Strava's own fastest 5 km inside the run when it sent one (best_5k_s), otherwise
     runs of 5 km or more (4.95 allows for GPS) at their average pace, which never flatters a longer run. */
  function run5k(r) {
    if (r && Number(r.best_5k_s) > 0) return Math.round(Number(r.best_5k_s));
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

  root.Score = { travelWeek, weighPaused, BODY, navyBodyFat, bodyBenchmarks, run5k, runRows, mmss, pace, normRows, goalSeries, adaptGoals, fmtGoal, T, ymd, parse, shift, daysBetween, today, mondayOf, isTrainingDay, food, entryKcal, entryProtein, scoreDay, streak, trend, slope, planKg, projection, weeklyTargets, setPlan, status, maintenance, deficit, coach, strengthTrend };
})(typeof window !== "undefined" ? window : globalThis);
