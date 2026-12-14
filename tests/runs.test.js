// Run: node tests/runs.test.js   (no dependencies)
// Runs from Strava (via Apple Health) count toward the 5 km benchmark.
require("../score.js");
const assert = require("node:assert/strict");
const S = globalThis.Score;
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("a 5.02 km run in 25:34 is a 25:28 5 km", () => assert.equal(S.run5k({ distance_km: 5.02, duration_s: 1534 }), 1528));
t("4.95 km counts (GPS), 4.9 km doesn't", () => {
  assert.equal(S.run5k({ distance_km: 4.95, duration_s: 1500 }), 1515);
  assert.equal(S.run5k({ distance_km: 4.9, duration_s: 1500 }), null);
});
t("a longer run counts at its average pace", () => assert.equal(S.run5k({ distance_km: 10, duration_s: 3000 }), 1500));
t("strings from the database work", () => assert.equal(S.run5k({ distance_km: "5.00", duration_s: "1650" }), 1650));
t("bad rows are ignored", () => {
  assert.equal(S.run5k(null), null);
  assert.equal(S.run5k({ distance_km: 5, duration_s: 0 }), null);
  assert.deepEqual(S.runRows([{ date: "2026-12-13", distance_km: 3, duration_s: 1000 }, null].filter(Boolean)), []);
});
t("runs feed the 5 km goal's best", () => {
  const rows = S.runRows([{ date: "2026-12-13", distance_km: 5.1, duration_s: 1700 }, { date: "2026-12-20", distance_km: 5, duration_s: 1640 }]);
  const g = S.adaptGoals(rows, "2026-12-21").find(x => x.key === "5k");
  assert.equal(g.best, 1640);
  assert.equal(g.series.length, 2);
});
t("a parkrun and a run: the faster wins", () => {
  const rows = [{ date: "2026-12-19", sets: { parkrun: [{ n: 1620 }] } }, ...S.runRows([{ date: "2026-12-13", distance_km: 5, duration_s: 1700 }])];
  assert.equal(S.adaptGoals(rows, "2026-12-21").find(x => x.key === "5k").best, 1620);
});
t("beating the 7 Feb target with a run moves later targets", () => {
  const rows = S.runRows([{ date: "2027-02-01", distance_km: 5, duration_s: 1740 }]);   // 29:00 vs 30:00
  const g = S.adaptGoals(rows, "2027-02-10").find(x => x.key === "5k");
  assert.deepEqual(g.cps, [1800, 1560, 1439]);
});
t("Strava's best 5 km inside a run wins over average pace", () => {
  assert.equal(S.run5k({ distance_km: 10, duration_s: 3300, best_5k_s: 1610 }), 1610);
  assert.equal(S.run5k({ distance_km: 3, duration_s: 900, best_5k_s: null }), null);
});
t("pace and time format", () => {
  assert.equal(S.pace({ distance_km: 5, duration_s: 1500 }), "5:00");
  assert.equal(S.mmss(1534), "25:34");
  assert.equal(S.mmss(3730), "1:02:10");
});
console.log(`${n} passed`);
