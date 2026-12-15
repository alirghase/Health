#!/usr/bin/env python3
"""Links from Today land on Add food: #add for today, #yesterday and #day=YYYY-MM-DD for a past day, which the picker names.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_food_links.py [base_url]
"""
import json, sys, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
T = datetime.date.today(); Y = T - datetime.timedelta(days=1); D3 = T - datetime.timedelta(days=3)
SEED = {"protein-log:v1": {"profile": {"weightKg": 90, "heightCm": 178, "targetKg": 76, "gPerKg": 2, "kcalTarget": 2000, "stepsPerDay": 10000, "age": 24},
                           "custom": [], "days": {}, "body": {}}}

def main():
    fails = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        ctx.add_init_script("(() => { if (!sessionStorage.getItem('s')) { const s = %s; for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.setItem('s', '1'); } })();" % json.dumps(SEED))
        ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.abort())
        page = ctx.new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        picker_on_screen = lambda: page.evaluate("(() => { const r = document.getElementById('picker').getBoundingClientRect(); return r.top >= -5 && r.top < innerHeight / 2; })()")

        for hsh, day, title in (("#add", T, "Add food"), ("#yesterday", Y, "Add to "), (f"#day={D3.isoformat()}", D3, "Add to ")):
            page.goto(BASE + "food.html" + hsh, wait_until="load"); page.wait_for_timeout(300)
            if not picker_on_screen(): fails.append(f"{hsh}: Add food should be on screen")
            if not page.text_content("#pickerTitle").startswith(title): fails.append(f"{hsh}: picker title {page.text_content('#pickerTitle')!r}")
            if "#" in page.url: fails.append(f"{hsh}: hash should be cleared, url {page.url}")
            page.locator("#search").fill("pear"); page.locator("#groups .tile", has_text="Pear").first.click()
            days = json.loads(page.evaluate("localStorage.getItem('protein-log:v1')"))["days"]
            if not any(e["name"] == "Pear" for e in days.get(day.isoformat(), [])): fails.append(f"{hsh}: pear should land on {day}, days: {list(days)}")
            page.locator("#search").fill("")

        page = ctx.new_page(); page.on("pageerror", lambda e: errs.append(str(e))); page.goto(BASE + "food.html#day=2999-01-01", wait_until="load")   # a future day is ignored
        if page.text_content("#pickerTitle") != "Add food": fails.append("a future #day should be ignored")
        if errs: fails.append(f"page errors: {errs}")
        b.close()
    print("\n".join(fails) or "PASS food links")
    return bool(fails)

if __name__ == "__main__":
    sys.exit(1 if main() else 0)
