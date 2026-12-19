// Run: node tests/today-logic.test.js   (no dependencies)
// Checks the Today screen's next-action decision table and warnings against score.js.
require("../score.js");
require("../today-logic.js");
const assert = require("node:assert/strict");
const { Score: S, TodayLogic: L } = globalThis;
S.setPlan({ startKg: 100, milestoneKg: 88, finalKg: 85, floorKg: 80 });   // test numbers, not anyone's

const NOW = "2026-12-11";                    // a Friday: a planned training day
const e = (protein, kcal) => ({ name: "x", protein, kcal, qty: 1 });
const day = (o = {}) => S.scoreDay({ date: NOW, entries: [], weight: null, steps: null, trained: false, ...o }, NOW);
const next = (hour, dayOpts, extra = {}) => L.nextAction({ hour, day: day(dayOpts), steps: dayOpts.steps ?? null,
  trainingDay: S.isTrainingDay(NOW), trained: !!dayOpts.trained, yesterdayLogged: true, ...extra });

let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("07:00, no weigh-in: weigh in first", () => assert.equal(next(7, {}).key, "weigh"));
t("11:30, no weigh-in: stops nagging about the scale", () => assert.notEqual(next(11.5, {}).key, "weigh"));
t("over the cap beats everything after the weigh-in", () => {
  const a = next(19, { weight: 90, entries: [e(170, 2300)] });
  assert.equal(a.key, "kcal"); assert.match(a.text, /^Over by 300 kcal\. Kitchen's closed\. Done eating today\.$/);
});
t("over the cap and short on protein: lean protein only", () => assert.match(next(19, { weight: 90, entries: [e(100, 2100)] }).text, /Lean protein only: 50 g to go/));
t("yesterday unlogged: opens yesterday on Food", () => {
  const a = next(9, { weight: 90 }, { yesterdayLogged: false });
  assert.equal(a.key, "yesterday"); assert.equal(a.href, "food.html#yesterday");
});
t("training day, no session, morning", () => assert.match(next(9, { weight: 90 }).text, /^Training day\./));
t("training day, no session, 18:00", () => assert.match(next(18, { weight: 90 }).text, /25-minute version counts/));
t("protein behind 14:00 pace (50% = 80 g)", () => {
  const a = next(14.5, { weight: 90, trained: true, entries: [e(62, 700)] });
  assert.equal(a.key, "protein"); assert.equal(a.text, "Eat 20 g protein now: 62 of 80 g due by 14:00. 1,300 kcal left.");
  assert.equal(a.href, "food.html#add");
});
t("protein on pace at 13:59 (only 25% due)", () => assert.notEqual(next(13.98, { weight: 90, trained: true, entries: [e(45, 500)] }).key, "protein"));
t("protein behind with few kcal left: lean only", () => assert.match(next(21, { weight: 90, trained: true, entries: [e(110, 1800)] }).text, /Lean only\.$/));
t("steps behind after 15:00", () => {
  const a = next(16, { weight: 90, trained: true, entries: [e(90, 900)], steps: 2000 });
  assert.equal(a.key, "steps"); assert.match(a.text, /^Walk 45 min now\. 2,000 steps synced, pace is 6,500 by 16:00\.$/);
});
t("steps unknown: no steps nag", () => assert.equal(next(16, { weight: 90, trained: true, entries: [e(90, 900)] }).key, "ok"));
t("else: on track line", () => assert.equal(next(16, { weight: 90, trained: true, entries: [e(90, 900)], steps: 9000 }).text, "On track. 1,100 kcal and 70 g protein left."));
t("rest day (Sat) skips training rule", () => {
  const sat = "2026-12-12", r = S.scoreDay({ date: sat, entries: [e(40, 400)], weight: 90, steps: null, trained: false }, sat);
  assert.equal(L.nextAction({ hour: 9, day: r, steps: null, trainingDay: S.isTrainingDay(sat), trained: false, yesterdayLogged: true }).key, "ok");
});
t("maintenance day uses the 2,800 cap", () => {
  const xmas = "2026-12-25", r = S.scoreDay({ date: xmas, entries: [e(160, 2500)], weight: 90, steps: null, trained: false }, xmas);
  assert.match(L.nextAction({ hour: 19, day: r, steps: null, trainingDay: false, trained: false, yesterdayLogged: true }).text, /^On track\. 300 kcal left, protein done\.$/);
});

// ---- warnings ----
function results(spec) {   // spec: date -> {entries, weight, steps, trained}
  const out = {};
  for (let i = 0; i <= 20; i++) { const d = S.shift(NOW, -i); out[d] = S.scoreDay({ date: d, entries: [], weight: null, steps: null, trained: false, ...(spec[d] || {}) }, NOW); }
  return out;
}
const D = i => S.shift(NOW, -i);
t("unlogged days since plan start only (7 Dec)", () => {
  const w = L.warnings({ now: NOW, results: results({ [D(1)]: { entries: [e(160, 1900)] } }), steps: {}, trained: [NOW], weighins: [], signedIn: false });
  assert.equal(w[0].key, "unlogged"); assert.match(w[0].text, /^3 of the last 4 days have no food logged/);
  assert.equal(w[0].href, "food.html#day=2026-12-09");   // opens the most recent blank day, ready to add food
});
t("over cap on 2 of last 3, with cost", () => {
  const spec = { [D(1)]: { entries: [e(160, 2500)] }, [D(2)]: { entries: [e(160, 1900)] }, [D(3)]: { entries: [e(160, 4038)] }, [D(4)]: { entries: [e(160, 1800)] } };
  const w = L.warnings({ now: NOW, results: results(spec), steps: {}, trained: [NOW], weighins: [], signedIn: false });
  assert.equal(w[0].key, "over"); assert.match(w[0].text, /\(2,500, 4,038\)\. That's 2,538 kcal of deficit gone, about 330 g of fat\./);
  assert.equal(w[1].key, "avg"); assert.match(w[1].text, /^7-day average 2,560 kcal over 4 logged days/);
  assert.equal(w.length, 2);
});
t("no session in 4 days; protein short two days; no '!' or 'failed'", () => {
  const spec = { [D(1)]: { entries: [e(120, 1800)] }, [D(2)]: { entries: [e(131, 1800)] }, [D(3)]: { entries: [e(160, 1800)] }, [D(4)]: { entries: [e(160, 1800)] } };
  const w = L.warnings({ now: NOW, results: results(spec), steps: {}, trained: [], weighins: [], signedIn: false });
  assert.deepEqual(w.map(x => x.key), ["session", "protein"]);
  for (const x of w) assert.doesNotMatch(x.text + x.fix, /!|failed/i);
});
t("steps gap is no longer a warning (syncNudge shows it instead)", () => {
  const spec = { [D(1)]: { entries: [e(160, 1800)] }, [D(2)]: { entries: [e(160, 1800)] }, [D(3)]: { entries: [e(160, 1800)] }, [D(4)]: { entries: [e(160, 1800)] } };
  const w = L.warnings({ now: NOW, results: results(spec), steps: { [D(3)]: 12000 }, trained: [D(1)], weighins: [], signedIn: true });
  assert.ok(!w.some(x => x.key === "steps"));
});
t("sync nudge: yesterday missing after one missed night", () => {
  const n = L.syncNudge({ now: NOW, steps: { [D(2)]: 9000, [D(3)]: 12000 }, signedIn: true, lastSyncAt: "2026-12-09T21:00:00Z" });
  assert.equal(n.key, "sync"); assert.equal(n.fix, "Sync now");
  assert.equal(n.href, "shortcuts://run-shortcut?name=Send%20to%20Lab");
  assert.match(n.text, /^Yesterday's steps haven't arrived/);
});
t("sync nudge: counts the missing days and names the last one in", () => {
  const n = L.syncNudge({ now: NOW, steps: { [D(3)]: 12000 }, signedIn: true, lastSyncAt: null });
  assert.equal(n.text, "Steps missing for 2 days (last day in: 8 Dec). Each scores a miss until they arrive.");
});
t("sync nudge: quiet when yesterday is in, signed out, or before the plan", () => {
  assert.equal(L.syncNudge({ now: NOW, steps: { [D(1)]: 1 }, signedIn: true, lastSyncAt: null }), null);
  assert.equal(L.syncNudge({ now: NOW, steps: {}, signedIn: false, lastSyncAt: null }), null);
  assert.equal(L.syncNudge({ now: S.T.start.date, steps: {}, signedIn: true, lastSyncAt: null }), null);
});
t("sync nudge: never synced", () => assert.match(L.syncNudge({ now: NOW, steps: {}, signedIn: true, lastSyncAt: null }).text, /^Steps have never synced/));
t("pace warning only once Score.status is ready", () => {
  const ws = Array.from({ length: 15 }, (_, i) => ({ date: S.shift(NOW, -i), kg: 100 - (14 - i) * 0.01 }));
  const w = L.warnings({ now: "2026-12-11", results: results({}), steps: {}, trained: [NOW], weighins: ws.slice(0, 5), signedIn: false });
  assert.ok(!w.some(x => x.key === "pace"));
  const later = "2026-12-28", ws2 = Array.from({ length: 15 }, (_, i) => ({ date: S.shift(later, -i), kg: 99.9 - (14 - i) * 0.01 }));
  const rs = {}; for (let i = 0; i <= 8; i++) { const d = S.shift(later, -i); rs[d] = S.scoreDay({ date: d, entries: [e(160, 1900)], weight: 90, steps: 12000, trained: true }, later); }
  const w2 = L.warnings({ now: later, results: rs, steps: Object.fromEntries(Object.keys(rs).map(d => [d, 12000])), trained: [later], weighins: ws2, signedIn: true });
  assert.equal(w2[0].key, "pace"); assert.match(w2[0].text, /^Trend .* kg vs .* kg on the plan line, losing 0\.1 kg a week\./);
});
t("no plan: weight numbers are null, nothing breaks", () => {
  S.setPlan(null);
  assert.equal(S.planKg(NOW), null);
  const ws = Array.from({ length: 15 }, (_, i) => ({ date: S.shift(NOW, -i), kg: 100 - (14 - i) * 0.1 }));
  const st = S.status(ws, NOW);
  assert.equal(st.planKg, null); assert.equal(st.toGo, null); assert.equal(st.eta ?? null, null);
  S.setPlan({ startKg: 100, milestoneKg: 88 });
  assert.equal(S.T.milestoneKg, 88); assert.ok(S.planKg(NOW) < 100);
});
console.log(`\n${n} passed`);

t("Morning weigh-ins can resume mid-programme without ending bodyweight training", () => {
  S.setPlan({ travelStart: "2026-12-21", weighResume: "2027-01-01" });
  for (const date of ["2026-12-31", "2027-01-01"]) {
    const day = S.scoreDay({ date, entries: [], weight: null }, date);
    assert.equal(S.travelWeek(date), 2);
    assert.equal(day.cap, 2000);
    assert.equal(day.points, date === "2026-12-31" ? 1 : 0);
    assert.equal(L.nextAction({ hour: 7, day }).key === "weigh", date === "2027-01-01");
  }
  S.setPlan(null);
});
