"""
Smoke test for a built K-Findy (works on the GitHub Pages build or the single-file preview).
Usage:  pip install playwright && playwright install chromium
        python tests/e2e/smoke.py http://localhost:4173/        (after `npm run build && npm run preview`)
"""
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
EXPECT_PWA = "--pwa" in sys.argv

def check(name, ok):
    print(("PASS " if ok else "FAIL ") + name)
    if not ok:
        raise SystemExit(1)

with sync_playwright() as p:
    for label, size, mobile in [("desktop", (1280, 800), False), ("phone", (390, 844), True)]:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": size[0], "height": size[1]}, has_touch=mobile, is_mobile=mobile)
        pg = ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.goto(URL)
        pg.wait_for_timeout(1500)
        check(f"{label}: title screen", pg.locator("h1").inner_text() == "K-Findy")
        if EXPECT_PWA and label == "desktop":
            check("manifest linked", pg.locator('link[rel="manifest"]').count() == 1)
            pg.wait_for_timeout(1500)
            check("service worker registered", pg.evaluate("navigator.serviceWorker.getRegistrations().then(r => r.length > 0)"))
        pg.get_by_role("button", name="Play solo").click()
        pg.wait_for_timeout(300)
        check(f"{label}: solo setup is just the spot count", pg.locator("#solo-panel [role=radio]").count() == 3 and pg.locator(".print, [role=tab]").count() == 0)
        pg.get_by_role("button", name="Start: 4 pictures").click()
        pg.wait_for_timeout(3000)
        check(f"{label}: both pictures drawn", pg.evaluate("document.querySelectorAll('.panel-art > svg').length === 2"))
        loaded = pg.evaluate("""() => new Promise(r => { const i = new Image(); i.onload = () => r(i.naturalWidth > 0); i.onerror = () => r(false); i.src = document.querySelector('.panel-art image').getAttribute('href'); })""")
        check(f"{label}: photo loaded", loaded)
        pg.get_by_role("button", name="Show answers").click()
        pg.wait_for_timeout(500)
        rings = pg.locator(".panel").first.locator(".mark-reveal").count()
        check(f"{label}: 5 answers revealed", rings == 5)
        pg.get_by_role("button", name="Next picture").click()
        pg.wait_for_timeout(3000)
        check(f"{label}: moved to picture 2 of 4", "Picture 2 of 4" in pg.locator(".play-title span").inner_text())
        pg.screenshot(path=f"smoke-{label}.png")
        real_errors = [e for e in errors if "fonts.g" not in e]
        check(f"{label}: no console errors", not real_errors)
        b.close()
print("All smoke checks passed.")
