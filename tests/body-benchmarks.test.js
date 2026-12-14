// Run: node tests/body-benchmarks.test.js   (no dependencies)
// Measurement benchmarks on Progress: each measure against its 7 Feb / 4 Apr / 6 Jun target.
require("../score.js");
const assert = require("node:assert/strict");
const S = globalThis.Score;
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
// Test numbers only, never anyone's real measurements.
const body = { waist: [96, 90, 84], neck: [38, 38, 38], chest: [100, 100, 102], whtr: [0.5, 0.48, 0.45], navy: [24, 20, 16], cw: [1.05, 1.1, 1.2] };

t("no targets in the profile: nothing to show", () => {
  S.setPlan({ startKg: 100, milestoneKg: 90 });
  assert.deepEqual(S.bodyBenchmarks({ "2026-12-14": { waist: 100 } }, 180, "2026-12-14"), []);
});
t("bad targets are dropped, good ones kept in display order", () => {
  S.setPlan({ body: { ...body, waist: [96, 90], hips: [1, 2, 3], chest: [100, "x", 102] } });
  assert.deepEqual(S.bodyBenchmarks({}, 180, "2026-12-14").map(r => r.id), ["navy", "whtr", "cw", "neck"]);
});
t("Navy tape body fat matches the published formula", () => {
  near(S.navyBodyFat(95, 35, 178), 495 / (1.0324 - 0.19077 * Math.log10(60) + 0.15456 * Math.log10(178)) - 450);
  assert.equal(S.navyBodyFat(30, 35, 178), null);
});
t("down measures follow a straight line from the first reading to the next checkpoint", () => {
  S.setPlan({ body });
  // 100 cm on 14 Dec, target 96 on 7 Feb (55 days). Halfway (11 Jan, 28 days) the aim is ~97.96.
  const b = { "2026-12-14": { waist: 100 }, "2027-01-11": { waist: 98 } };
  const w = S.bodyBenchmarks(b, 180, "2027-01-11").find(r => r.id === "waist");
  assert.equal(w.next, 0); near(w.aim, 100 - 4 * 28 / 55); assert.equal(w.state, "on track");
  assert.equal(S.bodyBenchmarks({ ...b, "2027-01-11": { waist: 99.5 } }, 180, "2027-01-11")[0].state, "behind");
  assert.equal(S.bodyBenchmarks({ ...b, "2027-01-11": { waist: 96 } }, 180, "2027-01-11")[0].state, "ahead");
});
t("after a checkpoint the line runs from that checkpoint's target", () => {
  S.setPlan({ body });
  const b = { "2026-12-14": { waist: 100 }, "2027-03-07": { waist: 93 } };   // 28 of 56 days from 7 Feb to 4 Apr
  const w = S.bodyBenchmarks(b, 180, "2027-03-07")[0];
  assert.equal(w.next, 1); near(w.aim, 96 - 6 * 28 / 56); assert.equal(w.state, "on track");
});
t("hold measures are a floor: behind only when more than a reading's noise below it", () => {
  S.setPlan({ body });
  const r = d => S.bodyBenchmarks({ "2026-12-14": d }, 180, "2026-12-14");
  const chest = x => r({ chest: x, waist: 100 }).find(m => m.id === "chest");
  assert.equal(chest(101).met, true); assert.equal(chest(101).state, "on track");
  assert.equal(chest(99.5).state, "on track"); assert.equal(chest(99.5).met, false);
  assert.equal(chest(98.5).state, "behind");
});
t("derived measures need their parts on the same day", () => {
  S.setPlan({ body });
  const b = { "2026-12-10": { neck: 38 }, "2026-12-14": { waist: 99, chest: 99 } };
  const by = id => S.bodyBenchmarks(b, 180, "2026-12-14").find(r => r.id === id);
  assert.equal(by("navy").last, null);
  near(by("whtr").last.v, 0.55); near(by("cw").last.v, 1);
  assert.equal(S.bodyBenchmarks(b, null, "2026-12-14").find(r => r.id === "whtr").last, null);
});
t("up measures that should rise (chest ÷ waist) follow a line too, not a floor", () => {
  S.setPlan({ body });
  const r = S.bodyBenchmarks({ "2026-12-14": { waist: 100, chest: 99 } }, 180, "2026-12-14").find(m => m.id === "cw");
  near(r.aim, 0.99); assert.equal(r.state, "on track"); assert.equal(r.met, false);
  const later = S.bodyBenchmarks({ "2026-12-14": { waist: 100, chest: 99 }, "2027-02-07": { waist: 99, chest: 99 } }, 180, "2027-02-07").find(m => m.id === "cw");
  near(later.aim, 1.05); assert.equal(later.state, "behind");
});
t("past the last checkpoint, June stays the target; future readings are ignored", () => {
  S.setPlan({ body });
  const b = { "2026-12-14": { waist: 100 }, "2027-07-01": { waist: 83 }, "2027-08-01": { waist: 70 } };
  const w = S.bodyBenchmarks(b, 180, "2027-07-01")[0];
  assert.equal(w.next, 2); assert.equal(w.last.v, 83); assert.equal(w.met, true);
});
t("ideals: shown with or without checkpoints; ideal-only rows get no verdict", () => {
  S.setPlan({ body: { waist: [96, 90, 84] }, ideal: { waist: 80, shoulders: 120, sw: 1.5, hips: 99, arm: "x" } });
  const r = S.bodyBenchmarks({ "2026-12-14": { waist: 100, shoulders: 110 } }, 180, "2026-12-14");
  assert.deepEqual(r.map(x => x.id), ["waist", "sw", "shoulders"]);
  assert.equal(r[0].ideal, 80); assert.equal(r[0].state, "on track");
  near(r[1].last.v, 1.1); assert.equal(r[1].cps, null); assert.equal(r[1].state, null);
  assert.equal(r[2].series.length, 1);
});
console.log(`\n${n} passed`);
