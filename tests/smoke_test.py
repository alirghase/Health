#!/usr/bin/env python3
"""Smoke test for the Health app: every page, signed out, with seeded localStorage.

Two modes per page:
  cdn-down : the supabase-js CDN request is aborted (phone with no signal / CDN outage)
  stub     : window.supabase is a fake client that reports "no session" (signed-out happy path)
Fails on any uncaught page error or console.error, or if seeded data is not rendered.

Usage:  (cd /home/claude/health && python3 -m http.server 8765) &
        python3 smoke_test.py [base_url]
"""
import json, sys, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
TODAY = datetime.date.today().isoformat()
YDAY = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()

SEED = {
    "protein-log:v1": {
        "profile": {"weightKg": 90.5, "heightCm": 178, "targetKg": 78, "gPerKg": 2.05, "kcalTarget": 2000, "stepsPerDay": 10000, "age": 24},
        "custom": [],
        "days": {TODAY: [{"id": "a1", "meal": "breakfast", "name": "Smoke Test Yoghurt", "serving": "", "protein": 20, "kcal": 150, "qty": 1, "t": 1}],
                 YDAY: [{"id": "a2", "meal": "lunch", "name": "Chicken breast", "serving": "", "protein": 31, "kcal": 165, "per100": True, "grams": 200, "t": 1}]},
        "body": {YDAY: {"weight": 90.5, "waist": 98}, TODAY: {"weight": 90.1}},
    },
    "train:v2": [{"id": f"{YDAY}_a", "date": YDAY, "session": "a", "entries": {"push-up": [{"reps": 12}, {"reps": 10}]}, "saved_at": 1}],
    "lab:v1": {"days": {TODAY: {"water": 3, "check": {"energy": 4}}}, "supps": []},
}

STUB = """
window.supabase = { createClient: () => {
  const q = new Proxy(function(){}, { get: (t, p) => p === 'then' ? (r => r({ data: null, error: { message: 'stub' } })) : () => q, apply: () => q });
  return {
    auth: {
      onAuthStateChange(cb) { setTimeout(() => cb('INITIAL_SESSION', null), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: async () => ({ data: null, error: { message: 'stub' } }),
      signUp: async () => ({ data: null, error: { message: 'stub' } }), signOut: async () => ({}),
    },
    from: () => q, rpc: async () => ({ data: null, error: { message: 'stub' } }),
  };
} };
"""

PAGES = [("index.html", None), ("food.html", "Smoke Test Yoghurt"), ("weight.html", "js:document.getElementById('kg').value === '90.1'"), ("train.html", None), ("lab.html", None), ("health-setup.html", None)]
IGNORE = ("favicon.ico",)

def run():
    failures, rows = 0, []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        for mode in ("cdn-down", "stub"):
            for page_name, expect in PAGES:
                ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-GB", timezone_id="Europe/London")
                ctx.add_init_script("(() => { const s = %s; if (!sessionStorage.getItem('seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); } })();" % json.dumps(SEED))
                ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.abort() if mode == "cdn-down" else r.fulfill(status=200, content_type="application/javascript", body=STUB))
                page = ctx.new_page()
                errs = []
                page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
                page.on("console", lambda m: errs.append(f"console.{m.type}: {m.text}") if m.type == "error" and not any(i in m.text for i in IGNORE) and "ERR_FAILED" not in m.text and "Failed to load resource" not in m.text else None)
                page.goto(BASE + page_name, wait_until="load")
                page.wait_for_timeout(800)
                body = page.inner_text("body")
                found = expect is None or (page.evaluate(expect[3:]) if expect.startswith("js:") else expect in body)
                ok = not errs and found and len(body.strip()) > 50
                # Data must survive the page load untouched (no page should clobber another page's store).
                after = page.evaluate("Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))")
                for k in SEED:
                    if k not in after:
                        ok = False; errs.append(f"localStorage key {k} vanished")
                rows.append((mode, page_name, "PASS" if ok else "FAIL", errs, None if found else expect))
                failures += not ok
                ctx.close()
        browser.close()
    for mode, name, res, errs, missing in rows:
        print(f"{res}  [{mode:8}] {name}")
        for e in errs: print("      ", e[:200])
        if missing: print(f"       expected text not rendered: {missing!r}")
    print(f"\n{len(rows) - failures}/{len(rows)} passed")
    return failures

if __name__ == "__main__":
    sys.exit(1 if run() else 0)
