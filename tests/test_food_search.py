#!/usr/bin/env python3
"""Food search: fruit like "pear" is findable and addable, and a search with no match offers to add it.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_food_search.py [base_url]
"""
import json, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
SEED = {"protein-log:v1": {"profile": {"weightKg": 90, "heightCm": 178, "targetKg": 76, "gPerKg": 2, "kcalTarget": 2000, "stepsPerDay": 10000, "age": 24},
                           "custom": [], "days": {}, "body": {}}}

def main():
    fails = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True); ctx = b.new_context()
        ctx.add_init_script("(() => { if (!sessionStorage.getItem('s')) { const s = %s; for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.setItem('s', '1'); } })();" % json.dumps(SEED))
        ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.abort())   # signed out, offline
        page = ctx.new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE + "food.html", wait_until="load")

        page.fill("#search", "pear")
        tile = page.locator("#groups .tile", has_text="Pear")
        if tile.count() != 1: fails.append(f"'pear' should show one Pear tile, got {tile.count()}")
        else:
            tile.click()
            days = json.loads(page.evaluate("localStorage.getItem('protein-log:v1')"))["days"]
            got = [e for d in days.values() for e in d if e["name"] == "Pear"]
            if not got or got[0]["kcal"] != 101 or got[0]["protein"] != 0.6: fails.append(f"Pear entry wrong: {got}")

        page.fill("#search", "quinoa salad")
        btn = page.locator("#addTyped")
        if btn.count() != 1: fails.append("no-match search should offer an add button")
        else:
            btn.click()
            if page.input_value("#cName") != "Quinoa salad": fails.append(f"custom name not prefilled: {page.input_value('#cName')!r}")
            if page.evaluate("document.activeElement.id") != "cProtein": fails.append("protein box should get focus")
        if errs: fails.append(f"page errors: {errs}")
        b.close()
    print("\n".join(fails) or "food search: OK")
    sys.exit(1 if fails else 0)

main()
