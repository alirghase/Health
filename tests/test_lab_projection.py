#!/usr/bin/env python3
"""Progress tab, signed in with a plan: the goal projection says when you'll reach the milestone at 0.7% a week,
draws the grey goal line and the dashed projection, and hides itself when there's no plan (signed out / not set).
Test numbers only, never anyone's real plan.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_lab_projection.py [base_url]
"""
import sys, os, json, math, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
TODAY = datetime.date.today()
# Flat at 100 kg for the last 4 days, so the trend is exactly 100.
BODY = [{"date": (TODAY - datetime.timedelta(days=i)).isoformat(), "measures": {"weight": 100}} for i in range(4)]
PLAN = {"startKg": 101, "milestoneKg": 90, "finalKg": 88, "floorKg": 85}

def stub(with_plan):
    profile = json.dumps({"plan": PLAN, "target_kg": 88} if with_plan else None)
    return """
window.supabase = { createClient: () => {
  const rows = { health_days: [], health_sync_keys: null, workouts: [], protein_days: [], body_measurements: %s, lab_days: [], health_runs: [], protein_profile: %s, lab_settings: null };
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
""" % (json.dumps(BODY), profile)

def page_for(p, with_plan):
    exe = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None
    browser = p.chromium.launch(executable_path=exe, headless=True) if exe else p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-GB", timezone_id="Europe/London")
    ctx.add_init_script("localStorage.clear()")
    ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=stub(with_plan)))
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errs.append(m.text))
    page.goto(BASE + "lab.html")
    return browser, page, errs

def run():
    # 100 -> 90 at 0.7%/week: ln(0.9)/ln(0.993) weeks = 105 days.
    days = math.ceil(7 * math.log(0.9) / math.log(0.993))
    hit = TODAY + datetime.timedelta(days=days)
    with sync_playwright() as p:
        browser, page, errs = page_for(p, True)
        page.locator("#proj svg").wait_for(state="visible", timeout=5000)
        say = page.locator("#proj .say").inner_text()
        want = f"90 kg by {hit.strftime('%a')} {hit.day} {hit.strftime('%b')} {hit.year}"
        assert "At this pace you'll hit" in say and want in say, (say, want)
        assert "15 weeks" in say, say
        also = page.locator("#proj .also").inner_text()
        assert "0.7% of body weight a week: 0.7 kg this week" in also, also
        assert "Then 88 kg by" in also, also
        assert "Your own pace adds a second date from" in also, also   # only 4 weigh-ins: own pace not ready yet
        # Grey goal line (solid, faint) and a dashed projection.
        assert page.locator("#proj svg line[stroke='var(--faint)']").count() == 1
        assert page.locator("#proj svg polyline[stroke-dasharray='5 5']").count() == 1
        # Weekly targets: a dot every Monday on the chart, some months labelled, and the list under it.
        assert page.locator("#proj svg circle.wk").count() >= 10, page.locator("#proj svg circle.wk").count()
        assert page.locator("#proj svg text.wk-lab").count() >= 2
        bench = page.locator("#proj .bench").text_content()
        assert "Weekly targets" in bench and "Mon" in bench and " kg" in bench, bench
        assert "plan hits goal" in bench, bench
        assert page.locator("#proj .bench .rows .now").count() >= 1   # this week is highlighted
        assert "All " in page.locator("#proj .bench summary").inner_text()
        page.locator("section[aria-label='Weight trend']").screenshot(path="/tmp/proj.png")
        assert not errs, errs
        browser.close()

        browser, page, errs = page_for(p, False)
        page.locator("#heroNum", has_text="kg trend").wait_for(timeout=5000)
        page.wait_for_timeout(300)
        assert page.locator("#proj").is_hidden()
        assert not errs, errs
        browser.close()
    print("PASS lab projection")

if __name__ == "__main__":
    run()
