#!/usr/bin/env python3
"""Your usual: foods you have at this meal come first, and a usual food logged by weight adds last time's grams in one tap.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_food_usual.py [base_url]
"""
import json, sys, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
T = datetime.date.today()
D = lambda n: (T - datetime.timedelta(days=n)).isoformat()
# Made-up history: salmon at breakfast (latest 180 g), apple and pear as snacks on more days than salmon.
days = {}
for n in range(1, 6):
    days[D(n)] = [{"id": f"a{n}", "meal": "snack", "name": "Apple", "serving": "1 medium", "protein": 0.5, "kcal": 80, "qty": 1, "t": 1},
                  {"id": f"p{n}", "meal": "snack", "name": "Pear", "serving": "1 medium", "protein": 0.6, "kcal": 101, "qty": 1, "t": 1}]
for n, g in ((2, 150), (1, 180)):
    days[D(n)].append({"id": f"s{n}", "meal": "breakfast", "name": "Salmon fillet", "serving": "raw, pack weight", "protein": 20, "kcal": 215, "per100": True, "grams": g, "t": 2})
SEED = {"protein-log:v1": {"profile": {"weightKg": 90, "heightCm": 178, "targetKg": 76, "gPerKg": 2, "kcalTarget": 2000, "stepsPerDay": 10000, "age": 24},
                           "custom": [], "days": days, "body": {}}}

def main():
    fails = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        ctx.add_init_script("(() => { if (!sessionStorage.getItem('s')) { const s = %s; for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.setItem('s', '1'); } })();" % json.dumps(SEED))
        ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.abort())
        page = ctx.new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE + "food.html", wait_until="load")
        usual = lambda: page.locator("#groups .group", has_text="Your usual").locator(".tile b").all_inner_texts()

        page.locator("#mealSeg button", has_text="Breakfast").click()
        if usual()[:1] != ["Salmon fillet"]: fails.append(f"breakfast: salmon should lead Your usual, got {usual()}")
        page.locator("#mealSeg button", has_text="Snacks").click()
        if set(usual()[:2]) != {"Apple", "Pear"}: fails.append(f"snacks: apple and pear should lead, got {usual()}")

        page.locator("#mealSeg button", has_text="Breakfast").click()
        tile = page.locator("#groups .group", has_text="Your usual").locator(".tile", has_text="Salmon fillet")
        if "180 g" not in tile.inner_text(): fails.append(f"salmon tile should show last time's 180 g: {tile.inner_text()!r}")
        tile.click()
        today = json.loads(page.evaluate("localStorage.getItem('protein-log:v1')"))["days"].get(T.isoformat(), [])
        got = [(e["name"], e.get("grams"), e["meal"]) for e in today]
        if got != [("Salmon fillet", 180, "breakfast")]: fails.append(f"one tap should log 180 g salmon at breakfast, got {got}")
        if not page.locator("#weigh").is_hidden(): fails.append("one tap should not open the weigh box")

        page.locator("#groups .group", has_text="Your usual").locator(".tile", has_text="Salmon fillet").locator(".other").click()
        if page.locator("#weigh").is_hidden(): fails.append("Other amount should open the weigh box")
        today = json.loads(page.evaluate("localStorage.getItem('protein-log:v1')"))["days"].get(T.isoformat(), [])
        if len(today) != 1: fails.append(f"Other amount should not add anything by itself, got {len(today)} entries")
        if errs: fails.append(f"page errors: {errs}")
        b.close()
    print("\n".join(fails) or "PASS food usual")
    return bool(fails)

if __name__ == "__main__":
    sys.exit(1 if main() else 0)
