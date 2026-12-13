#!/usr/bin/env python3
"""Progress tab, signed in: runs from Strava show with the best 5 km, a typed run is saved, and a missing
runs table (database not updated yet) never breaks the page.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_lab_runs.py [base_url]
"""
import sys, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
D1 = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
D3 = (datetime.date.today() - datetime.timedelta(days=3)).isoformat()

def stub(with_runs):
    runs = f"""[{{ started_at: '{D1}T11:40:00', date: '{D1}', distance_km: 5.02, duration_s: 1534, source: 'health' }},
                {{ started_at: '{D3}T07:05:00', date: '{D3}', distance_km: 3.1, duration_s: 1100, source: 'health' }}]""" if with_runs else "undefined"
    return """
window.__inserts = [];
window.supabase = { createClient: () => {
  const rows = { health_days: [], health_sync_keys: null, workouts: [], protein_days: [], body_measurements: [], lab_days: [] };
  const runs = %s; if (runs) rows.health_runs = runs;
  const builder = table => {
    const b = new Proxy(function(){}, { get: (t, p) => {
      if (p === 'then') return r => r({ data: table in rows ? rows[table] : null, error: table in rows ? null : { message: 'stub: no table' } });
      if (p === 'insert') return v => { window.__inserts.push([table, v]); return b; };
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
""" % runs

def page_for(p, with_runs):
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-GB", timezone_id="Europe/London")
    ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=stub(with_runs)))
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errs.append(m.text))
    page.goto(BASE + "lab.html")
    return browser, page, errs

def run():
    with sync_playwright() as p:
        browser, page, errs = page_for(p, True)
        page.locator("#runs .list").wait_for(state="visible", timeout=5000)
        hero = page.locator("#runs .hero-num").inner_text()
        assert "25:28" in hero, hero                       # 5.02 km in 25:34 -> 25:28 for 5 km
        assert " by " in page.locator("#runSide").inner_text()
        assert page.locator("#runs .list .pb").count() == 1
        assert "5:06/km" in page.locator("#runs .list").inner_text()   # 1534 s / 5.02 km
        page.fill("#runs input[name=time]", "24:50")
        page.click("#runs form button")
        page.wait_for_function("window.__inserts.length === 1", timeout=3000)
        table, row = page.evaluate("window.__inserts[0]")
        assert table == "health_runs" and row["duration_s"] == 1490 and row["distance_km"] == 5 and row["source"] == "manual", row
        page.wait_for_function("document.querySelector('#runs .hero-num').textContent.includes('24:50')", timeout=3000)
        page.fill("#runs input[name=time]", "3:00")      # 36 s/km: rejected, nothing sent
        page.click("#runs form button")
        page.wait_for_timeout(300)
        assert page.evaluate("window.__inserts.length") == 1
        assert not errs, errs
        browser.close()

        browser, page, errs = page_for(p, False)
        page.locator("#runs", has_text="one-time runs update").wait_for(state="visible", timeout=5000)
        assert page.locator("#runs .hero-num").inner_text().strip() == "–"
        assert not errs, errs
        browser.close()
    print("PASS lab runs")

if __name__ == "__main__":
    run()
