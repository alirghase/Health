#!/usr/bin/env python3
"""Signed in, last sync 3 days old: the stale warning must show a New key button that makes and shows a key.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_lab_stale_key.py [base_url]
"""
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"

STUB = """
window.supabase = { createClient: () => {
  const old = new Date(Date.now() - 3 * 864e5).toISOString();
  const rows = { health_sync_keys: { created_at: old, last_sync_at: old, last_result: { days: 1, steps: 1 } }, health_days: [] };
  const builder = table => {
    const b = new Proxy(function(){}, { get: (t, p) => p === 'then'
      ? (r => r({ data: table in rows ? rows[table] : null, error: table in rows ? null : { message: 'stub' } }))
      : () => b, apply: () => b });
    return b;
  };
  const session = { user: { id: 'u1', email: 'test@example.com' } };
  return {
    auth: {
      onAuthStateChange(cb) { setTimeout(() => cb('INITIAL_SESSION', session), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session }, error: null }), getUser: async () => ({ data: { user: session.user }, error: null }),
      signOut: async () => ({}),
    },
    from: builder, rpc: async name => name === 'health_new_key' ? { data: 'NEWKEY123', error: null } : { data: null, error: { message: 'stub' } },
  };
} };
"""

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-GB", timezone_id="Europe/London")
        ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=STUB))
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("dialog", lambda d: d.accept())
        page.goto(BASE + "lab.html")
        btn = page.locator("#stale button", has_text="New key")
        btn.wait_for(state="visible", timeout=5000)
        assert page.locator("#stale").is_visible(), "stale warning hidden"
        assert page.evaluate("document.getElementById('healthBox').open"), "fold not opened when stale"
        btn.click()
        page.locator("#health code", has_text="NEWKEY123").wait_for(state="visible", timeout=5000)
        assert page.locator("#stale button").count() == 0, "stale button should go once the key is shown"
        assert not errs, errs
        browser.close()
    print("PASS lab stale key")

if __name__ == "__main__":
    run()
