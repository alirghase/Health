#!/usr/bin/env python3
"""Progress tab, signed in: runs from Strava show with the best 5 km, a typed run is saved, and a missing
runs table (database not updated yet) never breaks the page.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_lab_runs.py [base_url]
"""
import sys, datetime, json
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
  const session = { access_token: 'tok', user: { id: 'u1', email: 'test@example.com' } };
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

setup_bodies = []
def strava_stub(state, calls):
    """Fake "strava" Edge Function. state: dict that the actions change."""
    def handle(route):
        req = route.request
        if req.method == "OPTIONS": return route.fulfill(status=200, body="ok")
        body = json.loads(req.post_data or "{}"); a = body.get("action"); calls.append(a)
        if a == "setup": setup_bodies.append(body)
        assert req.headers.get("authorization", "") == "Bearer tok", "no session token sent"
        if a == "setup":
            if not body.get("client_id", "").isdigit(): return route.fulfill(status=400, json={"error": "Client ID is the number on your Strava API page."})
            state["app"] = True
        if a == "start": return route.fulfill(status=200, json={"url": "https://www.strava.com/oauth/mobile/authorize?client_id=1"})
        if a == "disconnect": state["connected"] = False
        out = {"app": state.get("app", False), "connected": state.get("connected", False), "last_sync_at": state.get("last_sync_at"), "last_result": {"runs": 2}, "added": state.get("added", 0)}
        route.fulfill(status=200, json=out)
    return handle

def page_for(p, with_runs, strava=None, calls=None):
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-GB", timezone_id="Europe/London")
    ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=stub(with_runs)))
    ctx.route("**/functions/v1/strava", strava_stub(strava if strava is not None else {}, calls if calls is not None else []))
    ctx.route("https://www.strava.com/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<p>strava sign-in</p>"))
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

        # Strava, not set up: the setup steps, a bad Client ID is explained, a good one saves and opens Strava's sign-in.
        state, calls = {}, []
        browser, page, errs = page_for(p, True, state, calls)
        page.locator("#strava form").wait_for(state="visible", timeout=5000)
        assert "ruyopifsnvlkmzqbxnsi.supabase.co" in page.locator("#strava").inner_text()
        page.fill("#strava input[name=id]", "abc"); page.fill("#strava input[name=secret]", "f" * 40)
        page.click("#strava form button")
        page.locator("#strava .ferr", has_text="Client ID should be just a number").wait_for(timeout=3000)
        assert page.input_value("#strava input[name=secret]") == "f" * 40, "typed secret was wiped"
        assert calls.count("setup") == 0, "bad input shouldn't reach the server"
        page.fill("#strava input[name=id]", "123456"); page.fill("#strava input[name=secret]", "••••••••")
        page.click("#strava form button")
        page.locator("#strava .ferr", has_text="hidden").wait_for(timeout=3000)
        # Swapped boxes are fixed, not refused.
        page.fill("#strava input[name=id]", "ab" * 20); page.fill("#strava input[name=secret]", " 123456 ")
        with page.expect_navigation(url="https://www.strava.com/**", timeout=5000):
            page.click("#strava form button")
        assert calls[-2:] == ["setup", "start"], calls
        assert setup_bodies[-1] == {"action": "setup", "client_id": "123456", "client_secret": "ab" * 20}, setup_bodies
        assert not errs, errs
        browser.close()

        # Back from Strava, connected: the status line, new runs reloaded, and the address bar tidied.
        state, calls = {"app": True, "connected": True, "last_sync_at": datetime.datetime.now(datetime.timezone.utc).isoformat(), "added": 2}, []
        browser, page, errs = page_for(p, True, state, calls)
        page.goto(BASE + "lab.html?strava=connected")
        page.locator("#strava", has_text="Strava connected").wait_for(timeout=5000)
        assert "2 runs" in page.locator("#strava").inner_text()
        assert "strava=" not in page.url
        assert calls[0] == "sync", calls
        page.on("dialog", lambda d: d.accept())
        page.click("#strava button:has-text('Disconnect')")
        page.locator("#strava", has_text="One tap").wait_for(timeout=3000)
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
