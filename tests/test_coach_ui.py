#!/usr/bin/env python3
"""Progress shows the Coach card (pace, focus, strength) and the building-trend line says when pace will show;
Train lists every benchmark under "All goals". Signed in through a stubbed Supabase. Test numbers only.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_coach_ui.py [base_url]
"""
import sys, os, json, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
T = datetime.date.today()
D = lambda i: (T - datetime.timedelta(days=i)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())
LAST = [(MON - datetime.timedelta(days=7 - i)).isoformat() for i in range(7)]   # last Mon..Sun
# 12 daily weigh-ins: not enough days for pace yet.
BODY = [{"date": D(i), "measures": {"weight": 100 - 0.05 * (11 - i)}} for i in range(12)]
# Last week: every day logged at 1,800 kcal but only 40 g protein -> focus is protein.
FOOD = [{"date": d, "entries": [{"name": "x", "protein": 40, "kcal": 1800, "qty": 1}]} for d in LAST]
STEPS = [{"date": d, "steps": 12000} for d in LAST]
# Same two moves 20 days ago and 3 days ago, both stronger now.
WK = [{"date": D(20), "session": "x", "entries": {"push-up": [{"reps": 10}], "db-bench": [{"reps": 8, "kg": 20}]}},
      {"date": D(3), "session": "x", "entries": {"push-up": [{"reps": 14}], "db-bench": [{"reps": 10, "kg": 20}]}}]
WK += [{"date": d, "session": "x", "entries": {"push-up": [{"reps": 10}]}} for d in LAST[:4]]
PROFILE = {"plan": {"startKg": 101, "milestoneKg": 90}, "target_kg": 88, "height_cm": 180, "age": 30}
ROWS = dict(health_days=STEPS, health_sync_keys=None, workouts=[{**w, "id": f"{w['date']}_{i}", "saved_at": 1} for i, w in enumerate(WK)],
            protein_days=FOOD, body_measurements=BODY, lab_days=[], health_runs=[], protein_profile=PROFILE, lab_settings=None)
STUB = """
window.supabase = { createClient: () => {
  const rows = %s;
  const builder = table => { const b = new Proxy(function(){}, { get: (t, p) => {
      if (p === 'then') return r => r({ data: table in rows ? rows[table] : null, error: table in rows ? null : { message: 'stub' } });
      return () => b; }, apply: () => b }); return b; };
  const session = { user: { id: 'u1', email: 'test@example.com' } };
  return { auth: { onAuthStateChange(cb) { setTimeout(() => cb('INITIAL_SESSION', session), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session }, error: null }), getUser: async () => ({ data: { user: session.user }, error: null }), signOut: async () => ({}) },
    from: builder, rpc: async () => ({ data: null, error: { message: 'stub' } }), functions: { invoke: async () => ({ data: null, error: { message: 'stub' } }) } };
} };
""" % json.dumps(ROWS)

def run():
    with sync_playwright() as p:
        exe = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None
        browser = p.chromium.launch(executable_path=exe, headless=True) if exe else p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-GB", timezone_id="Europe/London")
        ctx.add_init_script("localStorage.clear()")
        ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=STUB))
        ctx.route("**/*.supabase.co/**", lambda r: r.abort())
        errs = []
        page = ctx.new_page()
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE + "lab.html")
        page.locator("#coach .call").first.wait_for(state="visible", timeout=5000)
        keys = page.locator("#coach .call").evaluate_all("els => els.map(e => e.dataset.key)")
        assert "focus" in keys and "strength" in keys, keys
        focus = page.locator("#coach .call[data-key=focus]").inner_text()
        assert "focus: protein" in focus and "0 of 7 days" in focus, focus
        strength = page.locator("#coach .call[data-key=strength]").inner_text()
        assert "Stronger on 2 of 2 moves" in strength, strength
        sub = page.locator("#heroSub").inner_text()
        assert "Building trend: 12 weigh-ins over 11 days. Pace shows from" in sub and "of 10" not in sub, sub
        also = page.locator("#proj .also").inner_text()
        assert "Your own pace adds a second date from" in also and "0 more" not in also, also

        page = ctx.new_page()
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE + "train.html")
        page.locator(".goals-all summary").wait_for(state="visible", timeout=5000)
        summ = page.locator(".goals-all summary").inner_text()
        assert summ.startswith("All ") and "goals" in summ and "on target for" in summ, summ
        page.locator(".goals-all summary").click()
        rows = page.locator(".goals-all .g")
        assert rows.count() >= 3, rows.count()
        text = page.locator(".goals-all").inner_text()
        assert "Push-ups" in text and "14" in text, text      # best push-up set
        assert "Jun:" in text, text                             # the June target under each
        assert "null" not in page.locator("#goal").inner_text()
        assert not errs, errs
        browser.close()
    print("ok - coach card, building-trend line and all goals")

if __name__ == "__main__":
    run()
