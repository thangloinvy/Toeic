# TOEIC Signal · 60–30–10

## Visual hierarchy

The three anchors are **sky `#80B4E3` (60)**, **night navy `#0D2143` (30)** and **yellow `#FEDF17` (10)**. This is a guideline for visual weight, not a pixel quota on each screen. Sky tints form most working areas. Navy grounds headings, structure and the feature panels. Yellow is reserved for the most important cue or action, never ordinary text on a pale background. White on sky/yellow is prohibited.

The **Signal ruler** keeps the own-brand geometry: fixed ticks, a stepped line, a navy target and a yellow marker set on the exact sky anchor. It is not a learner score, percentile, estimate or mastery metric. The inline SVG is static, decorative and hidden from assistive technology. Real numbers stay where the app already explains them, such as labeled scores or timers. The browser favicon and PWA icons use the same anchors and retain their original sizes.

- **Entry:** white-blue credential form first in the DOM, navy feature to its right, with the sky field behind the ruler. The decorative student panel drops away on narrow screens; the teacher entry retains its student link.
- **Today:** a navy recommendation panel with a yellow CTA, then the score ruler below the CTA on phones or beside it on desktop. The rest of the page uses tinted sky; the dock marks the selected option with yellow, a navy outline and `aria-current`.
- **Teacher:** sky-tinted work surfaces and sidebar, navy studio header, true sky priority field with navy copy, and clear primary/secondary actions. Existing workflow labels distinguish urgency, feedback and review status without depending on color.
- **Exam:** quiet near-white blue canvas and muted structural navy, no decorative ruler or ornamental motion. Keep the fixed phone footer, clear state labels and native confirmation. The least risky action receives focus first.
- Light mode as before. No changes to grading, task data, offline/PWA caching, or deep module layouts. The light/dark sidebar control continues to work. Unchecked legacy screens are not covered by this pass.

## Tokens

Source: `src/styles/atelier.css`. Use semantic roles rather than arbitrary colors. System UI fonts supply local Vietnamese body text; headlines use local Georgia/Times New Roman. In most features headings use 28–40 px; Today permits 24.8 px when topic names are long.

| Role | Value | Use |
|---|---|---|
| Sky anchor / canvas / sheet / inset | `#80B4E3` / `#E1EFFB` / `#F4F9FE` / `#D4E7F8` | Ruler field and inbox priority; quieter working surfaces |
| Ink and feature / muted | `#0D2143` / `#35546F` | Body, headings, structure and copy on sky; use `#FFFFFF` or `#D5E9FA` on navy |
| Primary / hover / press | `#0D2143` / `#214A75` / `#08172F` | Primary navigation/action on light surfaces |
| Yellow / hover / press | `#FEDF17` / `#FFE94E` / `#E3C300` | Primary accent on navy and active marker on light, always with navy foreground |
| Sky soft / rule / edge | `#EDF6FD` / `#A3C9E9` / `#315D86` | Quiet sky surfaces, decorative rule, darker edge |
| Success / caution / danger | `#1E5C4B` / `#755016` / `#983B54` | Legibility exceptions paired with readable labels, not brand colors |
| Rule / control / focus | `#BCD4EB` / `#557493` / `#0D2143` | Rule is decorative; controls and outlines are functional. Yellow focus on navy. |
| Exam paper / action | `#F0F6FC` / `#234266` | Calmer exam roles anchored in `.atelier-exam` |
| Radius / rhythm | 10 / 16 / 20 px; 4/8 px steps | Controls, panels, features/dialogs; 14–24 px page inset |
| Targets | 44 px min-height new actions; 62 px dock | Preserve phone targets through 320 px |

## States and motion

| State | Implementation |
|---|---|
| Rest | `atelier-button` default outline or `data-variant="primary"`, `"accent"`, `"success"`, `"inverse"` or `"ghost"`. A primary CTA is not repeated decoratively. |
| Hover / press | Precision-pointer hover changes color; yellow arrow moves 2 px without moving the target. A visible press color also responds to touch. |
| Focus / selection | 2 px with 3 px offset; dark ring on sky/yellow, yellow on navy; dock ring is inside. Use a stable selected mark plus ARIA state. Closed mobile drawer is inert; native submit dialog traps focus, restores it on Escape, and starts on the safe action. |
| Disabled / loading | Native disabled with readable text, a stable footprint, plain-language status and `aria-busy` as applicable. |
| Interactions | 120 ms for controls, 160 ms for card/rail using `cubic-bezier(.2,.7,.25,1)`. No animated dimensions or layout position. |
| Reveal | Bell/account overlays: 200 ms once, opacity plus 4 px translation using `cubic-bezier(.16,1,.3,1)`. No scrolling decorations or looping attention motion. |
| Reduced motion | Remove new movement and reveal transitions; all state changes remain visible immediately. Forced colors use solid borders/outlines and suppress decorative art. |

## Verify locally

```bash
npm run verify
npm run preview -- --host 127.0.0.1 --port 4288 --strictPort
# In another shell with Chrome and Python Playwright:
PYTHONDONTWRITEBYTECODE=1 python3 scripts/design_smoke.py --port 4288
```

Use `--screenshots /path/to/temp/folder` for synthetic demo captures. The smoke asserts the exact anchors in tokens and rendered surfaces, tests WCAG ratios on semantic pairs, and checks the keyboard ring, hover/press, reduced motion, responsive widths and next action visibility. Use `scripts/exam_smoke.py` with a local configured fixture to cover grade-and-next, retries and backups as well. These tests do not access production or certify untested legacy styles.
