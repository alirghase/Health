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
    start: { date: "2026-12-07", kg: 90.5 },
    milestoneKg: 78, floorKg: 72,
    planRatePerWeek: 0.007,              // 0.7% of body weight a week (Garthe 2011, Helms 2014)
    maintenanceDays: ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-31"],
    checkpoints: [
      { date: "2027-02-07", label: "7 Feb", goals: "Push-ups 25 · Pull-ups 3 · 5k 30:00" },
      { date: "2027-04-04", label: "4 Apr", goals: "Push-ups 33 · Pull-ups 8 · Bench 65×5 · Squat 80×5 · Deadlift 110×5 · 5k 27:00" },
      { date: "2027-06-06", label: "6 Jun", goals: "76 kg · Pull-ups 12 · Push-ups 40 · Bench 80×5 · Squat 110×5 · Deadlift 140×5 · 5k under 25:00" },
    ],
  };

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
  const planKg = date => T.start.kg * Math.pow(1 - T.planRatePerWeek, daysBetween(T.start.date, date) / 7);

  /* Where the weight stands against the plan line.
     Needs 10+ weigh-ins spread over 14+ days before it will judge pace: with fewer, noise (~0.6 kg a day) swamps the signal. */
  function status(weighins, now = today()) {
    const tr = trend(weighins);
    if (!tr.length) return { ready: false, count: 0, need: 10 };
    const cur = tr[tr.length - 1].trend, recent = weighins.filter(x => daysBetween(x.date, now) < 21 && daysBetween(x.date, now) >= 0);
    const span = recent.length ? daysBetween(recent.map(x => x.date).sort()[0], now) : 0;
    const plan = planKg(now), gap = cur - plan;
    const base = { trendKg: cur, planKg: plan, gap, toGo: Math.max(0, cur - T.milestoneKg), count: recent.length, need: 10 };
    if (recent.length < 10 || span < 14) return { ...base, ready: false };
    const s = slope(weighins, now, 21), perWeek = -s * 7, pct = perWeek / cur;
    const eta = perWeek > 0.05 ? shift(now, Math.round((cur - T.milestoneKg) / perWeek * 7)) : null;
    let state = "on track";
    if (gap > 0.75 || pct < 0.004) state = "behind";
    else if (pct > 0.011) state = "too fast";
    else if (gap < -0.75) state = "ahead";
    return { ...base, ready: true, perWeek, pct, eta, state };
  }

  root.Score = { T, ymd, parse, shift, daysBetween, today, mondayOf, isTrainingDay, food, entryKcal, entryProtein, scoreDay, streak, trend, slope, planKg, status };
})(typeof window !== "undefined" ? window : globalThis);
