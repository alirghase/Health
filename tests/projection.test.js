// Run: node tests/projection.test.js   (no dependencies)
// The goal projection on Progress: from the trend weight, at the plan's 0.7% a week, when you reach the goal.
require("../score.js");
const assert = require("node:assert/strict");
const S = globalThis.Score;
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("100 -> 90 kg at 0.7%/week takes 15 weeks (compounding)", () => {
  const p = S.projection(100, "2027-01-01", 90);
  // ln(0.9)/ln(0.993) = 14.999 weeks -> 105 days
  assert.equal(p.days, 105);
  assert.equal(p.date, "2027-04-16");
  assert.ok(Math.abs(p.perWeek - 0.7) < 1e-9);
});
t("kgAt follows the curve and stops at the goal", () => {
  const p = S.projection(100, "2027-01-01", 90);
  assert.equal(p.kgAt("2027-01-01"), 100);
  assert.ok(Math.abs(p.kgAt("2027-01-08") - 99.3) < 1e-9);
  assert.equal(p.kgAt("2027-12-31"), 90);
  assert.equal(p.kgAt("2026-12-01"), 100);   // before the start: today's weight
});
t("never earlier than straight-line maths at the starting rate", () => {
  const p = S.projection(100, "2027-01-01", 90);
  assert.ok(p.days >= Math.ceil(10 / 0.7 * 7));
});
t("a different rate", () => assert.equal(S.projection(100, "2027-01-01", 95, 0.005).days, Math.ceil(7 * Math.log(0.95) / Math.log(0.995))));
t("already at or under the goal: today", () => {
  const p = S.projection(89.5, "2027-01-01", 90);
  assert.equal(p.days, 0); assert.equal(p.date, "2027-01-01"); assert.equal(p.kgAt("2027-03-01"), 89.5);
});
t("missing numbers: null, never a made-up date", () => {
  assert.equal(S.projection(null, "2027-01-01", 90), null);
  assert.equal(S.projection(100, "2027-01-01", null), null);
  assert.equal(S.projection(100, null, 90), null);
  assert.equal(S.projection(100, "2027-01-01", 90, 0), null);
});
t("database strings work", () => assert.equal(S.projection("100", "2027-01-01", "90").days, 105));
console.log(`\n${n} passed`);
