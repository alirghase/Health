#!/usr/bin/env python3
"""Offline: after one visit, the app opens with no signal (service worker), supabase-js comes from the cache,
and Supabase requests are never answered from the cache.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_offline.py [base_url]
"""
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
CDN_STUB = "window.__cdnStub = true; window.supabase = undefined;"

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-GB", timezone_id="Europe/London")
        ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=CDN_STUB,
                                                              headers={"Access-Control-Allow-Origin": "*"}))
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE + "index.html")
        page.evaluate("navigator.serviceWorker.ready.then(() => true)")
        page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=5000)
        page.wait_for_timeout(500)   # let the install finish caching
        cached = page.evaluate("caches.open('health-v1').then(c => c.keys()).then(ks => ks.map(k => k.url))")
        for f in ["index.html", "food.html", "train.html", "lab.html", "score.js", "sw.js"][:5]:
            assert any(u.endswith(f) for u in cached), (f, cached)
        assert any("supabase-js@2.117.2" in u for u in cached), cached
        assert not any("supabase.co" in u for u in cached), cached

        ctx.set_offline(True)
        for path, sel in [("index.html", "#checks li"), ("food.html", "body"), ("lab.html", "body"), ("train.html", "body"), ("index.html?x=1", "#checks li")]:
            page.goto(BASE + path)
            page.locator(sel).first.wait_for(timeout=5000)
            assert page.evaluate("window.__cdnStub === true"), f"{path}: supabase-js not served from cache"
        assert page.locator("nav.appnav").is_visible()
        assert not errs, errs
        browser.close()
    print("PASS offline")

if __name__ == "__main__":
    run()
