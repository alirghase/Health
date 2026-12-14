#!/usr/bin/env python3
"""Progress tab, Measurements: each measure against its 7 Feb / 4 Apr / 6 Jun target from the private plan,
with derived rows (tape body fat, waist/height, chest/waist). Hidden when the plan has no measurement targets.
Test numbers only, never anyone's real measurements.

Usage:  (cd <repo> && python3 -m http.server 8765) &
        python3 tests/test_lab_body.py [base_url]
"""
import sys, os, json, math, datetime
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
TODAY = datetime.date.today()
# Flat at 100 kg for the last 4 days, so the trend is exactly 100.
BODY = [{"date": (TODAY - datetime.timedelta(days=i)).isoformat(), "measures": {"weight": 100}} for i in range(1, 4)]
BODY.append({"date": TODAY.isoformat(), "measures": {"weight": 100, "waist": 100, "neck": 38, "chest": 99, "arm": 30}})
BODY.append({"date": (TODAY - datetime.timedelta(days=30)).isoformat(), "measures": {"waist": 102, "chest": 99.5, "shoulders": 112}})
PLAN = {"startKg": 101, "milestoneKg": 90, "finalKg": 88, "floorKg": 85}
TARGETS = {"waist": [96, 90, 84], "navy": [24, 20, 16], "whtr": [0.53, 0.5, 0.47], "cw": [1.0, 1.05, 1.1], "chest": [100, 100, 102], "arm": [30, 30, 31], "thigh": [55, 55, 55]}
IDEAL = {"waist": 80, "shoulders": 120, "sw": 1.5, "arm": 37}

def stub(with_plan):
    profile = json.dumps({"plan": {**PLAN, "body": TARGETS, "ideal": IDEAL} if with_plan else PLAN, "target_kg": 88, "height_cm": "180"})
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
    with sync_playwright() as p:
        browser, page, errs = page_for(p, True)
        page.locator("#bodyb .grid").wait_for(state="visible", timeout=5000)
        grid = page.locator("#bodyb .grid")
        names = page.locator("#bodyb .grid .nm").all_inner_texts()
        assert len(names) == 9, names
        assert names[0].startswith("Waist (cm)") and "Body fat, tape" in names[1] and "Thigh" in names[-1], names
        assert "not measured yet" in names[-1], names          # thigh has a target but no reading
        text = grid.inner_text()
        assert "Shoulders ÷ waist" in text and "Shoulders (cm)" in text, text
        sw = [n for n in names if n.startswith("Shoulders ÷")][0]
        assert "targets set after first readings" in sw, sw   # ideal only, no checkpoints
        assert "0.56" in text, text                             # waist / height = 100 / 180
        assert "≥102" in text and "≥30" in text, text
        heads = page.locator("#bodyb .grid .h").all_inner_texts()
        assert [h.lower() for h in heads[1:5]] == ["now", "7 feb", "4 apr", "6 jun"], heads
        assert page.locator("#bodyb .grid .h.nx").count() == 1  # next checkpoint highlighted
        heads = page.locator("#bodyb .grid .h").all_inner_texts()
        assert heads[-1].lower() == "ideal", heads
        assert page.locator("#bodyb .grid .id").all_inner_texts()[1:3] == ["80", "–"] or "80" in page.locator("#bodyb .grid .id").all_inner_texts(), page.locator("#bodyb .grid .id").all_inner_texts()
        # The graph: a picker, two waist readings joined, dashed benchmarks with 3 checkpoint dots, the ideal line.
        page.locator("#bodyb .bplot svg").wait_for(timeout=3000)
        assert page.locator("#bodyb select option").count() >= 5
        assert page.locator("#bodyb .bplot circle.rd").count() == 2
        assert page.locator("#bodyb .bplot circle.cp").count() == 3
        assert page.locator("#bodyb .bplot line.ideal").count() == 1
        page.locator("#bodyb select").select_option("arm")
        assert page.locator("#bodyb .bplot circle.rd").count() == 1
        side = page.locator("#bodySide").inner_text()
        assert "of 6 on track" in side, side
        assert "under 7 Feb" in grid.inner_text() or "just under" in grid.inner_text()  # chest 99 vs 100 floor
        page.locator("#bodyb").screenshot(path="/tmp/body.png")
        assert not errs, errs
        browser.close()

        browser, page, errs = page_for(p, False)
        page.locator("#heroNum", has_text="kg trend").wait_for(timeout=5000)
        page.wait_for_timeout(300)
        assert page.locator("#bodyb").is_hidden()
        assert not errs, errs
        browser.close()
    print("PASS lab body")

if __name__ == "__main__":
    run()
