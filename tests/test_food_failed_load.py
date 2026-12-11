#!/usr/bin/env python3
"""Regression test: a failed cloud load followed by a tap must never shrink the day online.

A fake window.supabase (served in place of the CDN script) is signed in and holds a "server" with
three foods already logged today and two custom foods. Phase 1: every read fails (flaky signal) and
every write succeeds and is recorded. The test taps a food. It fails if any protein_days upsert
carries fewer entries than the server had for that date, if any protein_days row is deleted, or if
protein_profile is written with fewer custom foods than the server had.

Phase 2 (only meaningful on fixed code): reads start working, the page is told to retry. The test
then checks that the server ends up with the three original foods AND the one tapped while offline
(merged by entry id), and that the pending queue in localStorage is empty.

Usage:  (cd <repo> && python3 -m http.server 8772) &
        python3 test_food_failed_load.py [base_url]        # default http://127.0.0.1:8772/
Exit code 0 = pass, 1 = fail.
"""
import json, sys, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8772/"
PAGE = "food.html"
TODAY = datetime.date.today().isoformat()

SERVER_ENTRIES = [
    {"id": "s1", "meal": "breakfast", "name": "Protein yoghurt", "serving": "1 pot", "protein": 50, "kcal": 285, "qty": 1, "t": 1},
    {"id": "s2", "meal": "breakfast", "name": "Banana", "serving": "1 medium", "protein": 1, "kcal": 105, "qty": 1, "t": 2},
    {"id": "s3", "meal": "lunch", "name": "Tuna, drained", "serving": "1 can (~110 g)", "protein": 25, "kcal": 120, "qty": 2, "t": 3},
]
SERVER_CUSTOM = [{"id": "c1", "name": "Kebab", "serving": "", "protein": 40, "kcal": 900},
                 {"id": "c2", "name": "Shawarma wrap", "serving": "", "protein": 35, "kcal": 700}]

FAKE = r"""
(() => {
const TODAY = %(today)s;
const server = {
  protein_days: [{ user_id: "u1", date: TODAY, entries: %(entries)s, saved_at: 1 }],
  protein_profile: [{ user_id: "u1", weight_kg: 90.5, height_cm: 178, target_kg: 78, g_per_kg: 2.05, waist_target_cm: null, age: 24,
                      steps_per_day: 10000, kcal_target: 2000, custom_foods: %(custom)s, saved_at: 1 }],
  body_measurements: [], workouts: [],
};
window.__server = server;
window.__writes = [];
window.__readsFail = true;
const clone = v => JSON.parse(JSON.stringify(v));
function builder(table) {
  const q = { table, op: null, payload: null, opts: null, filters: [], single: false };
  const b = {
    select() { if (!q.op) q.op = "select"; return b; },
    upsert(p, o) { q.op = "upsert"; q.payload = p; q.opts = o; return b; },
    insert(p, o) { q.op = "insert"; q.payload = p; q.opts = o; return b; },
    update(p) { q.op = "update"; q.payload = p; return b; },
    delete() { q.op = "delete"; return b; },
    eq(c, v) { q.filters.push([c, v]); return b; },
    gte(c, v) { q.filters.push([c, v, "gte"]); return b; },
    order() { return b; }, limit() { return b; },
    maybeSingle() { q.single = true; return b; }, single() { q.single = true; return b; },
    then(res, rej) { return Promise.resolve().then(run).then(res, rej); },
  };
  const match = r => q.filters.every(([c, v, k]) => k === "gte" ? r[c] >= v : r[c] === v);
  function run() {
    const rows = server[table] || (server[table] = []);
    if (q.op === "select") {
      if (window.__readsFail) return { data: null, error: { message: "Failed to fetch" } };
      const hit = clone(rows.filter(match));
      return { data: q.single ? (hit[0] ?? null) : hit, error: null };
    }
    window.__writes.push(clone({ table, op: q.op, payload: q.payload, filters: q.filters }));
    if (q.op === "upsert" || q.op === "insert") {
      for (const p of [].concat(q.payload)) {
        const key = table === "protein_profile" ? r => r.user_id === p.user_id : r => r.user_id === p.user_id && r.date === p.date;
        const i = rows.findIndex(key);
        if (i >= 0) { if (!q.opts?.ignoreDuplicates) rows[i] = { ...rows[i], ...clone(p) }; }
        else rows.push({ user_id: "u1", ...clone(p) });
      }
    } else if (q.op === "delete") {
      server[table] = rows.filter(r => !match(r));
    }
    return { data: null, error: null };
  }
  return b;
}
const user = { id: "u1", email: "test@example.com" };
window.supabase = { createClient: () => ({
  auth: {
    onAuthStateChange(cb) { setTimeout(() => cb("INITIAL_SESSION", { user }), 0); return { data: { subscription: { unsubscribe() {} } } }; },
    getSession: async () => ({ data: { session: { user } }, error: null }),
    signOut: async () => ({ error: null }),
  },
  from: builder,
  rpc: async () => ({ data: null, error: { message: "no rpc" } }),
}) };
})();
""" % {"today": json.dumps(TODAY), "entries": json.dumps(SERVER_ENTRIES), "custom": json.dumps(SERVER_CUSTOM)}


def main():
    problems = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  locale="en-GB", timezone_id="Europe/London")
        ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        page.on("console", lambda m: errs.append(f"console.error: {m.text}") if m.type == "error" and "favicon" not in m.text else None)
        page.goto(BASE + PAGE, wait_until="load")
        page.wait_for_timeout(700)

        # Phase 1: reads fail. Tap a food ("Protein scoop" is in Staples, shown when there's no history).
        page.get_by_role("button", name="Protein scoop").first.click()
        page.wait_for_timeout(700)
        # A settings change too: it must not wipe the custom foods.
        page.evaluate("document.getElementById('settings').open = true")
        page.fill("#sSteps", "12000"); page.press("#sSteps", "Tab")
        page.wait_for_timeout(500)
        writes = page.evaluate("window.__writes")
        banner = page.inner_text("#banner") if page.is_visible("#banner") else ""

        def check_writes(ws, phase):
            for w in ws:
                if w["table"] == "protein_days" and w["op"] == "upsert":
                    for row in [w["payload"]] if isinstance(w["payload"], dict) else w["payload"]:
                        if row["date"] == TODAY and len(row["entries"]) < len(SERVER_ENTRIES):
                            problems.append(f"[{phase}] upsert protein_days {row['date']} with {len(row['entries'])} entries; the server had {len(SERVER_ENTRIES)}: "
                                            + ", ".join(e["name"] for e in row["entries"]))
                if w["table"] == "protein_days" and w["op"] == "delete":
                    problems.append(f"[{phase}] deleted protein_days {w['filters']}")
                if w["table"] == "protein_profile" and w["op"] in ("upsert", "insert"):
                    cf = (w["payload"] or {}).get("custom_foods")
                    if cf is not None and len(cf) < len(SERVER_CUSTOM):
                        problems.append(f"[{phase}] wrote protein_profile with {len(cf)} custom foods; the server had {len(SERVER_CUSTOM)}")

        check_writes(writes, "reads failing")
        print(f"Phase 1 (reads fail): {len(writes)} write(s) recorded: " + "; ".join(f"{w['table']}.{w['op']}" for w in writes))
        print(f"  banner: {banner!r}")
        if "load" not in banner.lower():
            problems.append("no load-failure banner shown")

        # Phase 2: signal comes back. Retry (button if present, else a visibility return), then check the merge.
        page.evaluate("window.__readsFail = false")
        retry = page.locator("#banner button")
        if retry.count():
            retry.first.click()
        else:
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_timeout(1200)
        writes2 = page.evaluate("window.__writes")[len(writes):]
        check_writes(writes2, "after retry")
        srv = page.evaluate("window.__server")
        day = next((r for r in srv["protein_days"] if r["date"] == TODAY), None)
        names = [e["name"] for e in (day or {}).get("entries", [])]
        print(f"Phase 2 (reads work): {len(writes2)} write(s); server now has today: {names}")
        for e in SERVER_ENTRIES:
            if e["name"] not in names:
                problems.append(f"server lost {e['name']!r}")
        if "Protein scoop" not in names:
            problems.append("the food tapped while offline never reached the server")
        if day and any(e.get("kcal") is None for e in day["entries"]):
            problems.append("an entry was saved without kcal")
        prof = srv["protein_profile"][0]
        if len(prof.get("custom_foods") or []) < len(SERVER_CUSTOM):
            problems.append("server lost custom foods")
        if prof.get("steps_per_day") != 12000:
            problems.append(f"settings change made offline didn't reach the server (steps_per_day={prof.get('steps_per_day')})")
        outbox = page.evaluate("Object.keys(localStorage).filter(k => k.includes('outbox')).map(k => localStorage.getItem(k))")
        if any(o and any((json.loads(o) or {}).get(k) for k in ("days", "body", "profile")) for o in outbox):
            problems.append(f"pending queue not emptied: {outbox}")
        problems.extend(errs)
        browser.close()

    if problems:
        print("\nFAIL")
        for pr in problems: print("  -", pr)
        sys.exit(1)
    print("\nPASS")


if __name__ == "__main__":
    main()
