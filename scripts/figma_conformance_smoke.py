"""Automated Figma-vs-Web computed-style conformance check (Playwright).

Compares real rendered DOM computed styles & layout geometry against
`tests/design-system/figma-baseline.json` (exported from Figma 3p9HuoatyEjQ1GN3MGvqXs).

Usage:
  PY=/usr/local/opt/python@3.11/bin/python3.11
  PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/figma_conformance_smoke.py --port 4277
"""
import argparse
import json
import pathlib
import sys
from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASELINE = json.loads((ROOT / "tests/design-system/figma-baseline.json").read_text(encoding="utf-8"))


def norm_hex(h: str) -> str:
    h = h.strip().upper()
    if len(h) == 4 and h.startswith("#"):
        return f"#{h[1]*2}{h[2]*2}{h[3]*2}"
    return h


def hex_to_rgb(h: str) -> str:
    h = norm_hex(h).lstrip("#")
    return f"rgb({int(h[0:2], 16)}, {int(h[2:4], 16)}, {int(h[4:6], 16)})"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=4277)
    parser.add_argument("--screenshots", type=pathlib.Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    origin = f"http://127.0.0.1:{args.port}"

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(channel="chrome", headless=True)
        except Exception:
            browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(f"{origin}/student", wait_until="networkidle")

        # 1. Verify root computed CSS variables match live Figma baseline 1:1
        css_vars = page.evaluate(
            """names => {
              const s = getComputedStyle(document.documentElement);
              return Object.fromEntries(names.map(n => [n, s.getPropertyValue(n).trim().toUpperCase()]));
            }""",
            list(BASELINE["tokens"].keys()),
        )
        mismatches = [
            f"{k}: got {css_vars.get(k)} != Figma {v.upper()}"
            for k, v in BASELINE["tokens"].items()
            if norm_hex(css_vars.get(k, "")) != norm_hex(v)
        ]
        assert not mismatches, "CSS variable drift vs Figma:\n" + "\n".join(mismatches)
        print(f"PASS root tokens: {len(css_vars)}/{len(BASELINE['tokens'])} match live Figma snapshot")

        # 2. No legacy roots or accidental anonymous sessions.
        retired = page.evaluate("""() => Array.from(getComputedStyle(document.documentElement))
            .filter(n => /^--(atelier|ux|folio|bank|journey|portal|before)-/.test(n))""")
        assert not retired, retired
        page.get_by_label("Mã PIN học sinh", exact=True).fill("5678")
        page.get_by_role("button", name="Vào Cổng Học sinh", exact=True).click()
        page.mouse.move(0, 0)
        page.locator(".today-explore-stage").wait_for()
        page.evaluate("document.fonts.ready")

        # 3. Measure the painted 16:9 stage independently from the grid columns.
        def check_art(vw, vh):
            scene = page.locator(".today-center-cluster .fc-story-scene")
            box = scene.bounding_box()
            target = BASELINE["frames"]["BP01"]["artworkPx"][f"{vw}x{vh}"]
            assert abs(box["width"] - target[0]) <= 1 and abs(box["height"] - target[1]) <= 1, (vw, box, target)
            assert box["x"] >= -1 and box["x"] + box["width"] <= vw + 1, box
            cta = page.locator(".today-main-action").bounding_box()
            assert box["y"] + box["height"] <= cta["y"] and cta["y"] + cta["height"] <= vh, (vw, box, cta)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            print(f"PASS BP01 artwork {vw}x{vh}: {box['width']:.1f}x{box['height']:.1f}, CTA bottom {cta['y'] + cta['height']:.1f}")


        for vw, vh, expected_cols in [
            (1440, 900, BASELINE["frames"]["BP01"]["desktop1440ColumnsPx"]),
            (1366, 768, BASELINE["frames"]["BP01"]["laptop1280ColumnsPx"]),
            (1280, 720, BASELINE["frames"]["BP01"]["laptop1280ColumnsPx"]),
        ]:
            page.set_viewport_size({"width": vw, "height": vh})
            page.mouse.move(0, 0)
            page.wait_for_timeout(200)
            metrics = page.evaluate(
                """() => {
                  const stage = document.querySelector('.today-explore-stage');
                  const bodyStyle = getComputedStyle(document.body);
                  const cta = document.querySelector('.today-main-action');
                  const ctaRect = cta ? cta.getBoundingClientRect() : null;
                  const ctaStyle = cta ? getComputedStyle(cta) : null;
                  return {
                    overflowX: document.documentElement.scrollWidth - window.innerWidth,
                    gridCols: stage ? getComputedStyle(stage).gridTemplateColumns : null,
                    uiFont: bodyStyle.fontFamily,
                    ctaBg: ctaStyle ? ctaStyle.backgroundColor : null,
                    ctaRadius: ctaStyle ? parseFloat(ctaStyle.borderRadius) : null,
                    header: document.querySelector('[data-testid="student-desktop-topbar"]').getBoundingClientRect().height,
                    ctaHeight: ctaRect ? ctaRect.height : null,
                  };
                }"""
            )
            assert metrics["overflowX"] <= 1, f"Horizontal overflow at {vw}x{vh}: {metrics['overflowX']}px"
            assert "Be Vietnam Pro" in metrics["uiFont"], f"Unexpected UI font: {metrics['uiFont']}"
            assert metrics["header"] == (56 if vw <= 1366 else 64), metrics
            assert metrics["gridCols"] and metrics["ctaBg"], metrics
            if metrics["gridCols"]:
                parts = metrics["gridCols"].split()
                assert parts[0] == f"{expected_cols[0]}px" and parts[-1] == f"{expected_cols[1]}px", (
                    f"BP01 {vw}x{vh} grid columns mismatch: got {metrics['gridCols']}, expected {expected_cols}"
                )
            if metrics["ctaBg"]:
                assert metrics["ctaBg"] == hex_to_rgb(BASELINE["components"]["explorePrimaryButtonBg"]), f"Explore CTA bg mismatch: {metrics['ctaBg']}"
                assert 10 <= metrics["ctaRadius"] <= 12, f"Explore CTA radius mismatch: {metrics['ctaRadius']}"
                assert metrics["ctaHeight"] >= 44, f"Explore CTA height < 44px: {metrics['ctaHeight']}"
            print(f"PASS BP01 Explore {vw}x{vh}: cols={metrics['gridCols']} overflowX={metrics['overflowX']}")

            check_art(vw, vh)
            if vw == 1280 and args.screenshots:
                page.screenshot(path=args.screenshots / "home.png", animations="disabled")

        # Verify hover independently from the resting color after the desktop checks.
        action = page.locator(".today-main-action")
        action.hover()
        page.wait_for_function("""bg => getComputedStyle(document.querySelector('.today-main-action'))
            .backgroundColor === bg""", arg=hex_to_rgb(BASELINE["tokens"]["--fc-explore-gold-hover"]))
        page.mouse.move(0, 0)

        # BP12. Grouped settings workspace with live preview, explicit save and separated account area.
        page.locator(".student-topbar .fc-avatar-btn").click()
        page.locator(".fc-account-popover").get_by_text("Cá nhân & Cài đặt", exact=True).click()
        preview = page.get_by_test_id("settings-live-preview")
        page.get_by_test_id("settings-tab-accessibility").click()
        switch = page.get_by_test_id("settings-toggle-reduce-motion")
        switch.wait_for()
        expect(preview).to_be_in_viewport(ratio=1)
        expect(switch).to_be_in_viewport(ratio=1)
        switch.click()
        page.get_by_test_id("settings-save-btn").click()
        page.wait_for_function("document.documentElement.classList.contains('fc-reduce-motion')")
        page.get_by_test_id("settings-back-btn").click()
        check_art(1280, 720)
        print("PASS BP12 settings and reduced motion")

        # 4. Portrait tablet and phone layouts.
        for vw, vh in [(768, 1024), (390, 844)]:
            page.set_viewport_size({"width": vw, "height": vh})
            page.wait_for_timeout(200)
            check_art(vw, vh)

        # 5. Use a separate local demo session for the teacher workspace.
        teacher = browser.new_page(viewport={"width": 1280, "height": 720})
        teacher.goto(origin)
        teacher.get_by_role("button", name="Vào ngay Cổng Giáo viên (Demo)").click()
        teacher.get_by_text("Giao bài & Kho đề", exact=True).click()
        teacher.mouse.move(0, 0)
        teacher.get_by_role("region", name="Kho đề", exact=True).wait_for()
        teacher.evaluate("document.fonts.ready")
        action = teacher.locator(".bank-main-action")
        action.wait_for()
        metrics = action.evaluate("""el => ({
          bg: getComputedStyle(el).backgroundColor,
          height: el.getBoundingClientRect().height,
          overflowX: document.documentElement.scrollWidth - window.innerWidth
        })""")
        assert metrics["bg"] == hex_to_rgb(BASELINE["components"]["studyPrimaryButtonBg"]), metrics
        assert metrics["height"] >= BASELINE["components"]["minTapTargetPx"], metrics
        assert metrics["overflowX"] <= 1, metrics
        print(f"PASS teacher Kho đề 1280x720: {metrics}")
        if args.screenshots:
            teacher.screenshot(path=args.screenshots / "bank.png", animations="disabled")

        browser.close()
    print("ALL FIGMA CONFORMANCE BROWSER CHECKS PASSED!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
