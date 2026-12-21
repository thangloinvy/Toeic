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
from playwright.sync_api import sync_playwright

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
    args = parser.parse_args()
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

        # 2. Check legacy alias convergence at runtime
        aliases = page.evaluate(
            """() => {
              const s = getComputedStyle(document.documentElement);
              return {
                atelierAction: s.getPropertyValue('--atelier-action').trim().toUpperCase(),
                uxAccent: s.getPropertyValue('--ux-accent').trim().toUpperCase(),
                fcPrimary: s.getPropertyValue('--fc-study-primary').trim().toUpperCase(),
                atelierPaper: s.getPropertyValue('--atelier-paper').trim().toUpperCase(),
                atelierInset: s.getPropertyValue('--atelier-inset').trim().toUpperCase(),
              };
            }"""
        )
        assert aliases["atelierAction"] == aliases["uxAccent"] == aliases["fcPrimary"] == "#4F52C8", aliases
        assert aliases["atelierPaper"] == "#FAF9F6" and aliases["atelierInset"] == "#F5F6FA", aliases
        print("PASS alias convergence: --atelier-* & --ux-* resolve to #4F52C8 / #FAF9F6 / #F5F6FA")

        # 3. Sign in with demo student PIN 4601 to audit Explore BP01
        pin_input = page.locator("input[type='password'], input[inputmode='numeric']").first
        if pin_input.is_visible():
            pin_input.fill("4601")
            page.get_by_role("button", name="Vào Cổng Học sinh").click()
            page.wait_for_selector(".today-explore-stage, [data-testid='student-hub-nav']", timeout=15000)
            page.wait_for_timeout(400)

        # 4. Audit Explore BP01 at 1440×900 and 1280×720
        for vw, vh, expected_cols in [
            (1440, 900, BASELINE["frames"]["BP01"]["desktop1440ColumnsPx"]),
            (1280, 720, BASELINE["frames"]["BP01"]["laptop1280ColumnsPx"]),
        ]:
            page.set_viewport_size({"width": vw, "height": vh})
            page.wait_for_timeout(200)
            metrics = page.evaluate(
                """() => {
                  const stage = document.querySelector('.today-explore-stage');
                  const bodyStyle = getComputedStyle(document.body);
                  const cta = document.querySelector('.today-explore-cta, .today-cta-gold, a.today-hero-cta, button.today-hero-cta');
                  const ctaRect = cta ? cta.getBoundingClientRect() : null;
                  const ctaStyle = cta ? getComputedStyle(cta) : null;
                  return {
                    overflowX: document.documentElement.scrollWidth - window.innerWidth,
                    gridCols: stage ? getComputedStyle(stage).gridTemplateColumns : null,
                    uiFont: bodyStyle.fontFamily,
                    ctaBg: ctaStyle ? ctaStyle.backgroundColor : null,
                    ctaRadius: ctaStyle ? parseFloat(ctaStyle.borderRadius) : null,
                    ctaHeight: ctaRect ? ctaRect.height : null,
                  };
                }"""
            )
            assert metrics["overflowX"] <= 1, f"Horizontal overflow at {vw}x{vh}: {metrics['overflowX']}px"
            assert "Be Vietnam Pro" in metrics["uiFont"], f"Unexpected UI font: {metrics['uiFont']}"
            if metrics["gridCols"]:
                parts = metrics["gridCols"].split()
                assert parts[0] == f"{expected_cols[0]}px" and parts[-1] == f"{expected_cols[1]}px", (
                    f"BP01 {vw}x{vh} grid columns mismatch: got {metrics['gridCols']}, expected {expected_cols}"
                )
            if metrics["ctaBg"]:
                assert metrics["ctaBg"] == hex_to_rgb("#FFDA79"), f"Explore CTA bg mismatch: {metrics['ctaBg']}"
                assert 10 <= metrics["ctaRadius"] <= 12, f"Explore CTA radius mismatch: {metrics['ctaRadius']}"
                assert metrics["ctaHeight"] >= 44, f"Explore CTA height < 44px: {metrics['ctaHeight']}"
            print(f"PASS BP01 Explore {vw}x{vh}: cols={metrics['gridCols']} overflowX={metrics['overflowX']}")

        # 5. Check mobile 390×844 no horizontal overflow
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(200)
        ov390 = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert ov390 <= 1, f"Horizontal overflow at 390x844: {ov390}px"
        print(f"PASS mobile 390x844 overflowX={ov390}")

        browser.close()
    print("ALL FIGMA CONFORMANCE BROWSER CHECKS PASSED!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
