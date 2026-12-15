#!/usr/bin/env python3
"""Today, signed in: a missed night of steps shows "Sync now" (runs the Shortcut), a refused Strava sync says so,
and both stay quiet when all is well.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_today_sync.py [base_url]
"""
import json, sys, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
TODAY = datetime.date.today()
day = lambda i: (TODAY - datetime.timedelta(days=i)).isoformat()

def stub(health_days):
    return """
window.supabase = { createClient: () => {
  const rows = { protein_days: [], body_measurements: [], workouts: [], health_runs: [], protein_profile: null,
    health_days: %s, health_sync_keys: { last_sync_at: new Date(Date.now() - 2 * 864e5).toISOString() } };
  const builder = table => {
    const b = new Proxy(function(){}, { get: (t, p) => p === 'then'
      ? (r => r({ data: table in rows ? rows[table] : null, error: table in rows ? null : { message: 'stub' } }))
      : () => b, apply: () => b });
    return b;
  };
  const session = { user: { id: 'u1', email: 'test@example.com' }, access_token: 't' };
  return {
    auth: {
      onAuthStateChange(cb) { setTimeout(() => cb('INITIAL_SESSION', session), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session }, error: null }), signOut: async () => ({}),
    },
    from: builder, rpc: async () => ({ data: null, error: { message: 'stub' } }),
  };
} };
""" % json.dumps(health_days)

def page_for(browser, health_days, strava_status, strava_body):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-GB", timezone_id="Europe/London", service_workers="block")
    ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=stub(health_days)))
    calls = []
    def strava(r):
        calls.append(r.request.post_data)
        r.fulfill(status=strava_status, content_type="application/json", body=json.dumps(strava_body), headers={"Access-Control-Allow-Origin": "*"})
    ctx.route("**/functions/v1/strava", strava)
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE + "index.html")
    page.wait_for_function("!document.getElementById('pts').classList.contains('wait')", timeout=5000)
    page.wait_for_timeout(400)
    return ctx, page, calls, errs

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)

        # Missed last night, Strava refuses: both lines show, Sync now runs the Shortcut.
        ctx, page, calls, errs = page_for(browser, [{"date": day(3), "steps": 11000}], 401, {"error": "Strava said no: connect Strava again."})
        link = page.locator('#sync a[data-key="sync"]')
        assert link.is_visible(), "Sync now missing"
        assert link.get_attribute("href") == "shortcuts://run-shortcut?name=Send%20to%20Lab", link.get_attribute("href")
        assert "Steps missing for 2 days" in link.inner_text(), link.inner_text()
        assert calls and json.loads(calls[0])["action"] == "sync", calls
        s = page.locator('#sync a[data-key="strava"]')
        assert s.is_visible() and "connect Strava again" in s.inner_text(), page.locator("#sync").inner_text()
        assert not errs, errs
        ctx.close()

        # All synced, Strava fine: nothing in the sync area.
        ctx, page, calls, errs = page_for(browser, [{"date": day(1), "steps": 11000}, {"date": day(0), "steps": 3000}], 200, {"connected": True, "added": 0})
        assert page.locator("#sync li").count() == 0, page.locator("#sync").inner_text()
        assert not page.locator("#sync").is_visible()
        assert len(calls) == 1, calls
        assert not errs, errs
        ctx.close()

        # Strava rate limit or outage: not your problem, so no line.
        ctx, page, calls, errs = page_for(browser, [{"date": day(1), "steps": 11000}], 429, {"error": "Strava is busy"})
        assert page.locator('#sync a[data-key="strava"]').count() == 0
        ctx.close()
        browser.close()
    print("PASS today sync")

if __name__ == "__main__":
    run()
