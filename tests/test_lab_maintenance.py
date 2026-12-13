#!/usr/bin/env python3
"""Progress tab: the maintenance calories card. With height, age and a weigh-in it shows the formula estimate
(Mifflin-St Jeor x 1.2 + steps), the deficit your calorie target makes, and when it starts learning from your data.
Without height/age it asks for them. Test numbers only, never anyone's real data.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_lab_maintenance.py [base_url]
"""
import sys, os, json, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
TODAY = datetime.date.today()
day = lambda i: (TODAY - datetime.timedelta(days=i)).isoformat()
BODY = [{"date": day(i), "measures": {"weight": 100}} for i in range(4)]   # trend exactly 100 kg
FOOD = [{"date": day(i), "entries": [{"name": "Test meal", "kcal": 2200, "protein": 40, "qty": 1}]} for i in range(1, 5)]

def stub(profile):
    return """
window.supabase = { createClient: () => {
  const rows = { health_days: [], health_sync_keys: null, workouts: [], protein_days: %s, body_measurements: %s, lab_days: [], health_runs: [], protein_profile: %s, lab_settings: null };
  const builder = table => {
    const b = new Proxy(function(){}, { get: (t, p) => {
      if (p === 'then') return r => r({ data: table in rows ? rows[table] : null, error: table in rows ? null : { message: 'stub: no table' } });
      return () => b;
    }, apply: () => b });
    return b;
  };
  const session = { user: { id: 'u1', email: 'test@example.com' } };
  return {
    auth: {
      onAuthStateChange(cb) { setTimeout(() => cb('INITIAL_SESSION', session), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session }, error: null }), getUser: async () => ({ data: { user: session.user }, error: null }),
      signOut: async () => ({}),
    },
    from: builder, rpc: async () => ({ data: null, error: { message: 'stub' } }),
  };
} };
""" % (json.dumps(FOOD), json.dumps(BODY), json.dumps(profile))

def page_for(p, profile):
    exe = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None
    browser = p.chromium.launch(executable_path=exe, headless=True) if exe else p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-GB", timezone_id="Europe/London")
    ctx.add_init_script("localStorage.clear()")
    ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=stub(profile)))
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errs.append(m.text))
    page.goto(BASE + "lab.html")
    return browser, page, errs

def run():
    with sync_playwright() as p:
        # rest 10*100 + 6.25*180 - 150 + 5 = 1980, desk 400, walk at 10k assumed 190 -> 2,570. Target 2,000: 570 deficit.
        browser, page, errs = page_for(p, {"height_cm": 180, "age": 30, "kcal_target": 2000})
        page.locator("#maint").wait_for(state="visible", timeout=5000)
        assert page.locator("#maintNum").inner_text().startswith("2,570"), page.locator("#maintNum").inner_text()
        assert page.locator("#maintSide").inner_text().lower() == "estimate"
        say = page.locator("#maint .say").inner_text()
        assert "between 2,270 and 2,870" in say and "570 kcal deficit" in say and "0.5 kg a week" in say and "plan 0.7" in say, say
        also = page.locator("#maint .also").inner_text()
        assert "Last 4 logged days you averaged 2,200: a 370 kcal deficit" in also, also
        assert "For 0.7% a week exactly: ~1,800 kcal" in also, also
        assert "resting 1,980 + daily life 400 + 10,000 steps 190 (10k assumed) + no logged sessions a week 0" in also, also
        assert "Rough (±300)" in also, also
        page.locator("#maint").screenshot(path="/tmp/maint.png")
        assert not errs, errs
        browser.close()

        browser, page, errs = page_for(p, {"kcal_target": 2000})
        page.locator("#maint").wait_for(state="visible", timeout=5000)
        assert "Add your height and age" in page.locator("#maint").inner_text()
        assert not errs, errs
        browser.close()
    print("ok - maintenance card")

if __name__ == "__main__":
    run()
