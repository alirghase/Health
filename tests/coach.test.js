// Run: node tests/coach.test.js   (no dependencies)
// The Coach card on Progress: pace against the plan, last week's weakest habit, and strength while cutting.
// Test numbers only, never anyone's real plan. Plan start is Mon 7 Dec 2026 (T.start.date).
require("../score.js");
const assert = require("node:assert/strict");
const S = globalThis.Score;
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
S.setPlan({ startKg: 100, milestoneKg: 90 });
const plan = d => S.planKg(d);
// Daily weigh-ins from the start, offset from the plan by off(date) kg.
const weigh = (to, off) => { const w = []; for (let d = "2026-12-07"; d <= to; d = S.shift(d, 1)) w.push({ date: d, kg: plan(d) + off(d) }); return w; };
const calls = (w, now, extra = {}) => S.coach({ weeks: S.weeklyTargets(w, 90, null, now), status: S.status(w, now), now, ...extra });
const pace = c => c.find(x => x.key === "pace");

t("no finished week yet: no pace call", () => {
  assert.equal(pace(calls(weigh("2026-12-10", () => 0), "2026-12-10")), undefined);
});
t("ahead in the first two weeks is water, not a reason to eat more", () => {
  const c = pace(calls(weigh("2026-12-15", () => -1), "2026-12-15"));
  assert.equal(c.tone, "good"); assert.match(c.head, /Ahead of plan by 1\.0 kg/); assert.match(c.text, /Don't add food yet/); assert.match(c.text, /Mon 21 Dec/);
});
t("more than 0.3 kg ahead two weeks running after the first fortnight: eat 250 more on lifting days", () => {
  const c = pace(calls(weigh("2027-01-05", () => -0.5), "2027-01-05"));
  assert.equal(c.tone, "warn"); assert.match(c.text, /250 kcal more on lifting days/);
});
t("only one week ahead by more than 0.3: on plan, change nothing", () => {
  const c = pace(calls(weigh("2027-01-05", d => d >= "2026-12-28" ? -0.4 : 0), "2027-01-05"));
  assert.equal(c.tone, "good"); assert.match(c.text, /Change nothing/);
});
t("losing over 1% a week is too fast, even when the weeks look on plan", () => {
  // Start on plan, then drop 1.5% a week for the last three weeks.
  const w = weigh("2027-01-12", d => 0).map(x => ({ ...x, kg: x.date < "2026-12-22" ? x.kg : 100 * 0.993 ** 2 * 0.985 ** (S.daysBetween("2026-12-21", x.date) / 7) - 0 }));
  const st = S.status(w, "2027-01-12");
  assert.ok(st.pct > 0.01, st.pct);
  const c = pace(S.coach({ weeks: S.weeklyTargets(w, 90, null, "2027-01-12"), status: st, now: "2027-01-12" }));
  assert.equal(c.tone, "warn"); assert.match(c.head, /too fast/);
});
t("two weeks behind: tighten logging, then trim", () => {
  const c = pace(calls(weigh("2027-01-05", () => 0.8), "2027-01-05"));
  assert.equal(c.tone, "warn"); assert.match(c.head, /Behind plan two weeks running/); assert.match(c.text, /log every bite/);
});
t("one week behind is noise", () => {
  const c = pace(calls(weigh("2027-01-05", d => d >= "2026-12-28" ? 0.8 : 0), "2027-01-05"));
  assert.equal(c.tone, "info"); assert.match(c.text, /One week is noise/);
});

const last = o => ({ kcalHit: 7, proteinHit: 7, stepsHit: 7, sessions: 4, kcal: 1800, logged: 7, ...o });
const focus = l => S.coach({ last: l, now: "2026-12-15" }).find(x => x.key === "focus");
t("every habit held: say so", () => { const c = focus(last({ stepsHit: 6 })); assert.equal(c.tone, "good"); assert.match(c.head, /Every habit held/); });
t("the weakest habit is the focus", () => {
  assert.match(focus(last({ proteinHit: 2, stepsHit: 4 })).head, /focus: protein/);
  assert.match(focus(last({ stepsHit: 1, proteinHit: 5 })).head, /focus: steps/);
  assert.match(focus(last({ sessions: 2 })).head, /focus: lifting/);   // 2 of 4 is worse than 6 of 7
});
t("calorie focus says why: over the cap, unlogged days, or under the floor", () => {
  assert.match(focus(last({ kcalHit: 3, kcal: 2200 })).text, /Average 2,200/);
  assert.match(focus(last({ kcalHit: 3, logged: 4 })).text, /3 days not logged/);
  assert.match(focus(last({ kcalHit: 3, kcal: 1400 })).text, /under the floor/);
});

const sess = (date, reps, kg) => ({ date, sets: { "db-bench": [{ n: reps, kg }], "push-up": [{ n: reps + 10 }] } });
t("strength: compares the last 14 days with the 14 before", () => {
  const up = S.strengthTrend([sess("2026-12-01", 8, 20), sess("2026-12-14", 10, 20)], "2026-12-15");
  assert.deepEqual(up.up.sort(), ["db-bench", "push-up"]); assert.equal(up.compared, 2);
  const c = S.coach({ sessions: [sess("2026-12-01", 8, 20), sess("2026-12-14", 10, 20)], now: "2026-12-15" }).find(x => x.key === "strength");
  assert.equal(c.tone, "good"); assert.match(c.head, /Stronger on 2 of 2/);
});
t("strength: falling on most moves is a warning", () => {
  const c = S.coach({ sessions: [sess("2026-12-01", 12, 22.5), sess("2026-12-14", 8, 20)], now: "2026-12-15" }).find(x => x.key === "strength");
  assert.equal(c.tone, "warn"); assert.match(c.text, /eat 250 kcal more on lifting days/);
});
t("strength: Progress's bare-rep sets with kg per move count too, time holds are left out", () => {
  const r = S.strengthTrend([{ date: "2026-12-01", sets: { "goblet-squat": [10], plank: [60] }, kg: { "goblet-squat": 16 } },
    { date: "2026-12-14", sets: { "goblet-squat": [10], plank: [40] }, kg: { "goblet-squat": 20 } }], "2026-12-15");
  assert.deepEqual(r.up, ["goblet-squat"]); assert.equal(r.compared, 1);
});
t("strength: one move isn't enough to call it", () => {
  assert.equal(S.coach({ sessions: [{ date: "2026-12-01", sets: { a: [{ n: 5 }] } }, { date: "2026-12-14", sets: { a: [{ n: 9 }] } }], now: "2026-12-15" }).length, 0);
});
t("status says when pace can be judged, instead of '13 of 10'", () => {
  const w = []; for (let i = 0; i < 12; i++) w.push({ date: S.shift("2026-12-04", i), kg: 100 });
  const st = S.status(w, "2026-12-15");
  assert.equal(st.ready, false); assert.equal(st.count, 12); assert.equal(st.span, 11); assert.equal(st.readyOn, "2026-12-18");
  const few = S.status([{ date: "2026-12-15", kg: 100 }], "2026-12-15");
  assert.equal(few.readyOn, "2026-12-29");   // 14 days from the first weigh-in
});
console.log(`${n} passed`);
