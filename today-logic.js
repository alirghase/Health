/* today-logic.js — the words on the Today screen: the one next action and the honest warnings.
   Pure functions: no DOM, no Supabase, no clock (the caller passes the time in), so node can test them.
   Every score, streak and trend number comes from window.Score (score.js); this file only decides what to say.

   Next action: one line, always a verb, first rule that matches wins (accountability review §3).
   Warnings: at most 2, ranked; each says the number, what it costs and one fix (§4). Blunt, no "!" and no "failed". */
(function (root) {
  const S = () => root.Score;
  const int = n => Math.round(n).toLocaleString("en-GB");
  const kg1 = n => (Math.round(n * 10) / 10).toFixed(1);
  const short = s => S().parse(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const hhmm = h => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
  const up = (n, step) => Math.ceil(n / step) * step;

  // Protein due by time of day: a quarter of the target by 10:00, half by 14:00, three quarters by 18:00, all by 21:00.
  const PROTEIN_PACE = [[21, 1], [18, .75], [14, .5], [10, .25]];
  function proteinDue(h, target) { for (const [at, f] of PROTEIN_PACE) if (h >= at) return { at, g: target * f }; return { at: null, g: 0 }; }
  // Steps due: a straight line from 0 at 07:00 to the target at 21:00.
  const stepsDue = (h, target) => Math.max(0, Math.min(target, target * (h - 7) / 14));

  /* ctx = {
       hour:       decimal hour now (7.5 = 07:30)
       day:        Score.scoreDay(...) for today
       steps:      today's synced steps, or null
       trainingDay, trained: booleans for today
       yesterdayLogged: true/false, or null when yesterday is before the plan started
     }
     returns { key, text, href } */
  function nextAction(ctx) {
    const T = S().T, h = ctx.hour, d = ctx.day, f = d.food, cap = d.cap;
    const get = k => d.items.find(i => i.key === k);
    const kcalLeft = cap - f.kcal, proteinLeft = Math.max(0, T.protein - f.protein);

    if (h < 11 && get("weigh").state !== "hit")
      return { key: "weigh", text: "Weigh in now. Before food or water.", href: "#weigh" };

    if (f.kcal > cap)
      return { key: "kcal", href: "food.html#add", text: `Over by ${int(f.kcal - cap)} kcal. Kitchen's closed.` +
        (f.protein < T.proteinPass ? ` Lean protein only: ${int(up(T.proteinPass - f.protein, 5))} g to go.` : " Done eating today.") };

    if (ctx.yesterdayLogged === false)
      return { key: "yesterday", text: "Log yesterday's food from memory. An estimate beats a blank.", href: "food.html#yesterday" };

    if (ctx.trainingDay && !ctx.trained) {
      const text = h >= 20 ? "Session still owed. 25 minutes now keeps the point."
        : h >= 17 ? "Session still owed. The 25-minute version counts. Start before 20:00."
        : "Training day. Pick a time and start the session.";
      return { key: "train", text, href: "train.html" };
    }

    const due = proteinDue(h, T.protein);
    if (f.protein < due.g) {
      const lean = kcalLeft < proteinLeft * 6 ? " Lean only." : "";
      return { key: "protein", href: "food.html#add",
        text: `Eat ${int(up(due.g - f.protein, 10))} g protein now: ${int(f.protein)} of ${int(due.g)} g due by ${hhmm(due.at)}. ${int(Math.max(0, kcalLeft))} kcal left.${lean}` };
    }

    if (ctx.steps != null && h >= 15) {
      const pace = stepsDue(h, T.steps);
      if (ctx.steps < pace - 2000)
        return { key: "steps", href: null,
          text: `Walk ${Math.min(120, Math.ceil((pace - ctx.steps) / 100))} min now. ${int(ctx.steps)} steps synced, pace is ${int(up(pace, 100))} by ${hhmm(h)}.` };
    }

    return { key: "ok", href: null, text: proteinLeft > 0
      ? `On track. ${int(Math.max(0, kcalLeft))} kcal and ${int(proteinLeft)} g protein left.`
      : `On track. ${int(Math.max(0, kcalLeft))} kcal left, protein done.` };
  }

  /* ctx = {
       now:      today's date string
       results:  date -> Score.scoreDay result (finished days and today)
       steps:    date -> steps (only synced days)
       trained:  sorted array of dates with a session
       weighins: [{date, kg}]
       signedIn: steps only sync when signed in, so the steps warning needs it
     }
     returns up to 2 of { key, text, fix, href } */
  function warnings(ctx) {
    const Sc = S(), T = Sc.T, now = ctx.now, out = [];
    const start = T.start.date;
    // Finished days inside the plan, newest first.
    const past = n => Array.from({ length: n }, (_, i) => Sc.shift(now, -1 - i)).filter(d => d >= start);
    const r = d => ctx.results[d];

    // 1. Unlogged days in the last 7.
    const unlogged = past(7).filter(d => !r(d) || !r(d).food.logged);
    if (unlogged.length)
      out.push({ key: "unlogged", href: `food.html#day=${unlogged[0]}`,
        text: unlogged.length === 1
          ? `${short(unlogged[0])} has no food logged, so it scored 0 and the week's average is a guess.`
          : `${unlogged.length} of the last ${Math.min(7, past(7).length)} days have no food logged. Each one scored 0 and the week's average is a guess.`,
        fix: unlogged.length === 1 ? "Log it from memory. An estimate beats a blank." : "Log them from memory. An estimate beats a blank." });

    // 2. Over the cap on 2 of the last 3 finished days.
    const last3 = past(3).filter(d => r(d) && r(d).food.logged);
    const over = last3.filter(d => r(d).food.kcal > r(d).cap);
    if (over.length >= 2) {
      const excess = over.reduce((s, d) => s + r(d).food.kcal - r(d).cap, 0);
      out.push({ key: "over", href: "food.html#add",
        text: `Over the cap on ${over.length} of the last 3 days (${over.map(d => int(r(d).food.kcal)).join(", ")}). That's ${int(excess)} kcal of deficit gone, about ${int(excess / 7.7)} g of fat.`,
        fix: "Today: log before you eat." });
    }

    // 3. 7-day calorie average above 2,100 with 4+ logged days.
    const logged7 = past(7).filter(d => r(d) && r(d).food.logged);
    if (logged7.length >= 4) {
      const avg = logged7.reduce((s, d) => s + r(d).food.kcal, 0) / logged7.length;
      if (avg > 2100) {
        const deficit = Math.max(0, T.kcalMaintenance - avg), perWeek = deficit * 7 / 7700;
        out.push({ key: "avg", href: "food.html",
          text: `7-day average ${int(avg)} kcal over ${logged7.length} logged days. That leaves a ~${int(deficit)} kcal deficit: about ${kg1(perWeek)} kg a week, not 0.7.`,
          fix: "Every day under 2,000 this week, no exceptions." });
      }
    }

    // 4. No session in 4 days.
    const lastSession = [...(ctx.trained || [])].filter(d => d <= now).sort().pop();
    if (lastSession !== now) {
      const since = lastSession ? Sc.daysBetween(lastSession, now) : Sc.daysBetween(start, now);
      if (since >= 4)
        out.push({ key: "session", href: "train.html",
          text: lastSession ? `${since} days since your last session (${short(lastSession)}). In a deficit, no lifting means part of the loss is muscle.`
                            : `No session logged since the plan started ${since} days ago. In a deficit, no lifting means part of the loss is muscle.`,
          fix: "Do the 25-minute version today." });
    }

    // 5. Protein under 150 g two finished days running (logged days; an empty day is warning 1).
    const [y1, y2] = past(2);
    if (y1 && y2 && [y1, y2].every(d => r(d) && r(d).food.logged && r(d).food.protein < T.proteinPass))
      out.push({ key: "protein", href: "food.html#add",
        text: `Protein short two days running (${int(r(y2).food.protein)} g, ${int(r(y1).food.protein)} g). In an 800 kcal deficit you pay for that in muscle.`,
        fix: "First meal today: 50 g." });

    // 6. Steps not syncing is syncNudge's job: it shows above the warnings, so two other warnings can't hide it.

    // 7. Pace, only once the trend is trustworthy (10+ weigh-ins over 14+ days).
    if (Sc.weighPaused(now)) return out.slice(0, 2);
    const st = Sc.status(ctx.weighins || [], now);
    if (st.ready && st.state === "behind")
      out.push({ key: "pace", href: "food.html",
        text: `Trend ${kg1(st.trendKg)} kg vs ${kg1(st.planKg)} kg on the plan line, losing ${kg1(st.perWeek)} kg a week.` +
          (T.milestoneKg == null ? "" : st.eta ? ` At this pace ${kg1(T.milestoneKg)} kg lands ${short(st.eta)} ${st.eta.slice(0, 4)}.` : ` At this pace ${kg1(T.milestoneKg)} kg doesn't land.`),
        fix: "+2,000 steps a day this week before cutting food." });
    else if (st.ready && st.state === "too fast")
      out.push({ key: "pace", href: "food.html",
        text: `Losing ${kg1(st.perWeek)} kg a week (${(st.pct * 100).toFixed(1)}% of body weight). Too fast: it costs muscle and lifts.`,
        fix: "Add 150 kcal of carbs around training." });

    return out.slice(0, 2);
  }

  /* Missed steps sync. The 21:00 automation sends nothing when the phone is locked (Health is encrypted then),
     so a missing yesterday is the signal, not a 2-day gap. One tap runs the Shortcut; it backfills 7 days.
     ctx = { now, steps: date -> steps, signedIn, lastSyncAt: ISO time of the last sync or null }
     returns null or { key, text, fix, href } */
  const SHORTCUT_URL = "shortcuts://run-shortcut?name=" + encodeURIComponent("Send to Lab");
  function syncNudge(ctx) {
    const Sc = S(), now = ctx.now, start = Sc.T.start.date, yesterday = Sc.shift(now, -1);
    if (!ctx.signedIn || yesterday < start || ctx.steps[yesterday] != null) return null;
    let missing = 0;
    for (let d = yesterday; d >= start && ctx.steps[d] == null && missing < 7; d = Sc.shift(d, -1)) missing++;
    const synced = Object.keys(ctx.steps).filter(d => d < now && ctx.steps[d] != null).sort().pop();
    const text = !synced && !ctx.lastSyncAt ? "Steps have never synced, so every day scores a miss on steps."
      : missing === 1 ? "Yesterday's steps haven't arrived, so it scores a miss on steps until they do."
      : `Steps missing for ${missing === 7 ? "7+" : missing} days${synced ? ` (last day in: ${short(synced)})` : ""}. Each scores a miss until they arrive.`;
    return { key: "sync", text, fix: "Sync now", href: SHORTCUT_URL };
  }

  root.TodayLogic = { nextAction, warnings, syncNudge, proteinDue, stepsDue, SHORTCUT_URL };
})(typeof window !== "undefined" ? window : globalThis);
