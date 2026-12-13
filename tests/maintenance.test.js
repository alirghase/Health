// Run: node tests/maintenance.test.js   (no dependencies)
// Maintenance calories: a formula estimate from day one, blended into your own intake + weight trend as data builds.
// Test numbers only, never anyone's real data.
require("../score.js");
const assert = require("node:assert/strict");
const S = globalThis.Score;
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
S.setPlan({ startKg: 100 });   // plan starts 2026-12-07 (score.js), so adaptive data counts from 2026-12-21

const days = (from, count) => Array.from({ length: count }, (_, i) => S.shift(from, i));
const flat = (from, count, v) => Object.fromEntries(days(from, count).map(d => [d, v]));
const base = { heightCm: 180, age: 30, steps: {}, sessions: [], intake: {} };

t("formula: Mifflin x 1.2, default 10k steps, no sessions", () => {
  const m = S.maintenance({ ...base, weighins: [{ date: "2026-12-13", kg: 100 }], now: "2026-12-13" });
  // rest 10*100 + 6.25*180 - 150 + 5 = 1980; desk 396 -> 400; walk 0.5*100*5000*180*0.415/1e5 = 186.75 -> 190
  assert.deepEqual(m.parts, { rest: 1980, desk: 400, walk: 190, train: 0 });
  assert.equal(m.formula, 2570); assert.equal(m.kcal, 2570);
  assert.equal(m.confidence, "rough"); assert.equal(m.range, 300); assert.equal(m.adaptive, null);
  assert.equal(m.readyOn, "2027-01-04");
});
t("formula uses real steps and logged sessions from the last 14 days", () => {
  const m = S.maintenance({ ...base, weighins: [{ date: "2026-12-13", kg: 100 }], now: "2026-12-13",
    steps: flat("2026-11-29", 14, 15000), sessions: ["2026-12-01", "2026-12-02", "2026-12-04", "2026-12-05", "2026-11-20"] });
  assert.equal(m.steps, 15000); assert.equal(m.sessionsPerWeek, 2);   // 4 sessions in 14 days; 20 Nov is too old
  assert.equal(m.parts.walk, 370); assert.equal(m.parts.train, 60);   // 373.5; 2*200/7 = 57
});
t("calories for the plan's 0.7% a week", () => {
  const m = S.maintenance({ ...base, weighins: [{ date: "2026-12-13", kg: 100 }], now: "2026-12-13" });
  assert.equal(m.forPlan, 2570 - 770);   // 100 kg * 0.007 * 7700 / 7 = 770
});
t("missing height, age or weight: null, never a made-up number", () => {
  assert.equal(S.maintenance({ ...base, weighins: [], now: "2026-12-13" }), null);
  assert.equal(S.maintenance({ ...base, heightCm: null, weighins: [{ date: "2026-12-13", kg: 100 }] }), null);
  assert.equal(S.maintenance({ ...base, age: undefined, weighins: [{ date: "2026-12-13", kg: 100 }] }), null);
});

// Eating 2,000 a day and losing exactly 0.1 kg a day = 2,000 + 770 = 2,770 maintenance.
const losing = (from, count, start = 100) => days(from, count).map((d, i) => ({ date: d, kg: start - 0.1 * i }));
t("the first two weeks of the plan are ignored (water and glycogen)", () => {
  const m = S.maintenance({ ...base, weighins: losing("2026-12-07", 14), intake: flat("2026-12-07", 14, 2000), now: "2026-12-21" });
  assert.equal(m.adaptive, null); assert.equal(m.why, "data"); assert.equal(m.data.days, 0);
});
t("28 clean days: all adaptive, good confidence", () => {
  const m = S.maintenance({ ...base, weighins: losing("2026-12-21", 28), intake: flat("2026-12-21", 28, 2000), now: "2027-01-18" });
  assert.equal(m.adaptive.kcal, 2770); assert.equal(m.share, 1); assert.equal(m.kcal, 2770);
  assert.equal(m.confidence, "good"); assert.ok(Math.abs(m.adaptive.perWeek + 0.7) < 1e-9);
});
t("14 clean days: a third adaptive, two thirds formula", () => {
  const m = S.maintenance({ ...base, weighins: losing("2026-12-21", 14), intake: flat("2026-12-21", 14, 2000), now: "2027-01-04" });
  assert.equal(m.data.days, 14); assert.ok(Math.abs(m.share - 1 / 3) < 1e-9);
  assert.equal(m.kcal, Math.round((2770 / 3 + m.formula * 2 / 3) / 10) * 10); assert.equal(m.confidence, "medium");
});
t("only the last 28 days count", () => {
  const w = [...days("2026-12-21", 30).map(d => ({ date: d, kg: 100 })), ...losing("2027-01-20", 28, 100)];
  const intake = { ...flat("2026-12-21", 30, 3000), ...flat("2027-01-20", 28, 2000) };
  assert.equal(S.maintenance({ ...base, weighins: w, intake, now: "2027-02-17" }).adaptive.kcal, 2770);
});
t("food logged on under 80% of days: not used", () => {
  const intake = flat("2026-12-21", 20, 2000);   // 20 of 28
  const m = S.maintenance({ ...base, weighins: losing("2026-12-21", 28), intake, now: "2027-01-18" });
  assert.equal(m.adaptive, null); assert.equal(m.why, "logging"); assert.equal(m.kcal, m.formula);
});
t("too few weigh-ins: not used", () => {
  const w = losing("2026-12-21", 28).filter((_, i) => i % 4 === 0);   // 7 weigh-ins
  const m = S.maintenance({ ...base, weighins: w, intake: flat("2026-12-21", 28, 2000), now: "2027-01-18" });
  assert.equal(m.why, "data");
});
t("1,000+ kcal from the formula is treated as a logging gap", () => {
  const m = S.maintenance({ ...base, weighins: losing("2026-12-21", 28), intake: flat("2026-12-21", 28, 400), now: "2027-01-18" });
  assert.equal(m.adaptive, null); assert.equal(m.why, "noise");   // 400 + 770 = 1,170, vs formula ~2,500
});
t("deficit: kcal under maintenance and kg a week", () => {
  const d = S.deficit(2770, 2000); assert.equal(d.kcal, 770); assert.ok(Math.abs(d.kgPerWeek - 0.7) < 1e-9);
  assert.equal(S.deficit(2770, 3000).kcal, -230);
  assert.equal(S.deficit(null, 2000), null); assert.equal(S.deficit(2770, 0), null);
});
console.log(`\n${n} passed`);
