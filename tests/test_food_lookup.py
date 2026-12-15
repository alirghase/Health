#!/usr/bin/env python3
"""Look it up: a search can fetch label values from Open Food Facts (mocked here); a tap saves the food to
My foods by weight and opens the weigh box. A busy server (HTML instead of JSON) shows a retry, not an error.
Saving "X and Y" when "X & Y" is already in My foods doesn't make a duplicate.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_food_lookup.py [base_url]
"""
import json, sys, datetime
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
T = datetime.date.today().isoformat()
SEED = {"protein-log:v1": {"profile": {"weightKg": 90, "heightCm": 178, "targetKg": 76, "gPerKg": 2, "kcalTarget": 2000, "stepsPerDay": 10000, "age": 24},
                           "custom": [{"id": "c1", "name": "Cauliflower & Broccoli Florets", "serving": "", "protein": 3, "kcal": 30, "per100": True}], "days": {}, "body": {}}}
# Made-up products, not real label data.
PRODUCTS = {"products": [
    {"product_name": "Test Houmous", "brands": "Shopco,Other", "quantity": "200 g", "nutriments": {"proteins_100g": 6.2, "energy-kcal_100g": 301.4}},
    {"product_name": "Kj Only Crackers", "brands": "", "nutriments": {"proteins_100g": 10, "energy_100g": 1674}},
    {"product_name": "No Protein Listed", "brands": "X", "nutriments": {"energy-kcal_100g": 100}},
]}

def main():
    fails, calls, mode = [], [], {"busy": False}
    def off(route):
        calls.append(route.request.url)
        if mode["busy"]: route.fulfill(status=503, content_type="text/html", body="<!DOCTYPE html><p>busy</p>")
        else: route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=json.dumps(PRODUCTS))
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        ctx.add_init_script("(() => { if (!sessionStorage.getItem('s')) { const s = %s; for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.setItem('s', '1'); } })();" % json.dumps(SEED))
        ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.abort())
        ctx.route("**/world.openfoodfacts.org/**", off)
        page = ctx.new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE + "food.html", wait_until="load")
        store = lambda: json.loads(page.evaluate("localStorage.getItem('protein-log:v1')"))

        page.fill("#search", "ho")
        if page.locator("#lookUp").count(): fails.append("no lookup for under 3 letters")
        page.fill("#search", "test houmous")
        if calls: fails.append("typing must not call the API (their limit is 10 searches a minute)")

        mode["busy"] = True
        page.click("#lookUp"); page.wait_for_timeout(300)
        if "Couldn't look it up" not in page.inner_text("#groups"): fails.append("busy server should say it couldn't look it up")
        mode["busy"] = False
        page.click("#lookUp"); page.wait_for_timeout(300)
        q = parse_qs(urlparse(calls[-1]).query)
        if q.get("search_terms") != ["test houmous"] or q.get("tag_0") != ["united-kingdom"]: fails.append(f"query sent: {q}")
        tiles = page.locator("#groups .lookup .tile")
        names = tiles.locator("b").all_inner_texts()
        if names != ["Shopco Test Houmous", "Kj Only Crackers"]: fails.append(f"results should skip foods without protein: {names}")
        if "400 kcal" not in tiles.nth(1).inner_text(): fails.append(f"kJ should convert to kcal: {tiles.nth(1).inner_text()!r}")

        tiles.first.click()
        if page.locator("#weigh").is_hidden(): fails.append("a result should open the weigh box")
        mine = [c for c in store()["custom"] if c["name"] == "Shopco Test Houmous"]
        if not mine or mine[0].get("per100") is not True or mine[0]["kcal"] != 301 or mine[0]["protein"] != 6.2: fails.append(f"saved to My foods wrong: {mine}")
        page.fill("#weighGrams", "50"); page.locator("#weigh button.primary").click()
        got = [(e["name"], e.get("grams")) for e in store()["days"].get(T, [])]
        if got != [("Shopco Test Houmous", 50)]: fails.append(f"logged: {got}")

        # A near-duplicate name doesn't add a second My foods entry.
        page.fill("#cName", "cauliflower and broccoli florets"); page.fill("#cProtein", "3"); page.check("#cPer100")
        page.locator("#customForm button[type=submit]").click()
        n = sum(1 for c in store()["custom"] if "florets" in c["name"].lower())
        if n != 1: fails.append(f"'and' vs '&' should not duplicate My foods, got {n}")
        if errs: fails.append(f"page errors: {errs}")
        b.close()
    print("\n".join(fails) or "PASS food lookup")
    return bool(fails)

if __name__ == "__main__":
    sys.exit(1 if main() else 0)
