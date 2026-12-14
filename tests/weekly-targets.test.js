// Run: node tests/weekly-targets.test.js   (no dependencies)
// Weekly benchmarks on Progress: what the scale should read each Monday on the 0.7%-a-week plan, and how each week did.
require("../score.js");
const assert = require("node:assert/strict");
const S = globalThis.Score;
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
// Test numbers only, never anyone's real plan. Start is Mon 7 Dec 2026 (T.start.date).
S.setPlan({ startKg: 100, milestoneKg: 90 });

t("a target every Monday from the start, compounding 0.7% a week", () => {
  const r = S.weeklyTargets([], 90, null, "2026-12-14");
  assert.equal(r[0].date, "2026-12-07"); near(r[0].kg, 100);
  assert.equal(r[1].date, "2026-12-14"); near(r[1].kg, 99.3);
  assert.equal(r[2].date, "2026-12-21"); near(r[2].kg, 100 * 0.993 ** 2);
  for (const x of r.slice(0, -1)) assert.equal(S.parse(x.date).getDay(), 1);
});
t("ends with the goal row on the day the plan reaches it", () => {
  const r = S.weeklyTargets([], 90, null, "2026-12-14"), last = r.at(-1);
  assert.equal(last.goal, true); assert.equal(last.kg, 90);
  assert.equal(last.date, S.projection(100, "2026-12-07", 90).date);
  assert.ok(r.slice(0, -1).every(x => x.kg > 90 && x.date < last.date));
  assert.equal(r.length - 1, 15);   // 15 Mondays before the goal (105 days)
});
t("targets are fixed: they don't move when you check later", () => {
  const a = S.weeklyTargets([], 90, null, "2026-12-14"), b = S.weeklyTargets([], 90, null, "2027-02-01");
  assert.deepEqual(a.map(x => [x.date, x.kg]), b.map(x => [x.date, x.kg]));
});
t("a week's actual is the average of its weigh-ins, judged against the plan on those days", () => {
  const w = [{ date: "2026-12-14", kg: 99.8 }, { date: "2026-12-17", kg: 99.2 }, { date: "2026-12-20", kg: 99.5 }, { date: "2026-12-21", kg: 98 }];
  const wk = S.weeklyTargets(w, 90, null, "2026-12-21")[1];
  assert.equal(wk.actual.n, 3); near(wk.actual.kg, 99.5);
  const plan = (S.projection(100, "2026-12-07", 90).kgAt("2026-12-14") + S.projection(100, "2026-12-07", 90).kgAt("2026-12-17") + S.projection(100, "2026-12-07", 90).kgAt("2026-12-20")) / 3;
  near(wk.diff, 99.5 - plan); assert.equal(wk.state, "on track");
});
t("behind and ahead past 0.5 kg; empty weeks have no verdict", () => {
  const r = S.weeklyTargets([{ date: "2026-12-07", kg: 101 }, { date: "2026-12-14", kg: 98.5 }], 90, null, "2026-12-28");
  assert.equal(r[0].state, "behind"); assert.equal(r[1].state, "ahead");
  assert.equal(r[2].actual, undefined); assert.equal(r[2].past, true); assert.equal(r[5].past, false);
});
t("no start weight: targets start this Monday from the trend", () => {
  S.setPlan({ milestoneKg: 90 });
  const r = S.weeklyTargets([], 90, 95, "2027-01-06");
  assert.equal(r[0].date, "2027-01-04"); near(r[0].kg, 95);
  S.setPlan({ startKg: 100, milestoneKg: 90 });
});
t("nothing to show: at the goal already, or no numbers", () => {
  S.setPlan(null);
  assert.deepEqual(S.weeklyTargets([], 90, 89, "2027-01-06"), []);
  assert.deepEqual(S.weeklyTargets([], 90, null, "2027-01-06"), []);
  assert.deepEqual(S.weeklyTargets([], null, 95, "2027-01-06"), []);
});
console.log(`\n${n} passed`);
