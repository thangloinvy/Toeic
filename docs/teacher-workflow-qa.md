# Design QA: teacher grading workflow

final result: passed

## Visual truth and render

Three approved Product Design source images were opened as images, then materialized by ChatGPT Library. Each was compared side by side against a Chromium capture at the same 1586 × 992 CSS viewport, device pixel ratio 1, without resampling. The left pane of each comparison is source, the right pane is app. Cropped comparisons retained original pixels. Additional 320 × 800 and 390 × 844 browser states verify the adaptive version (there was no mobile source).

| State | Approved source image in Library | App capture | Side-by-side evidence |
| --- | --- | --- | --- |
| Flat queue | `exec-4e0b7309-0e86-4dba-af5e-77b50e598962.png` | `teacher-flat-1586.png` | `comparison-flat-full.png`, `comparison-flat-focus.png` |
| Priority home | `exec-74ed4513-721f-461d-8146-531b7f8ccc27.png` | `teacher-priority-1586.png` | `comparison-priority-full.png`, `comparison-priority-focus.png` |
| Grading desk | `exec-8b2cf7b8-8934-4539-926d-9311074690fb.png` | `teacher-desk-1586.png` (pending), `teacher-desk-ready-1586.png` (local verdict applied, not submitted) | `comparison-desk-full.png`, `comparison-desk-focus.png` |

The figures compare visual structure, not fictional text: the build is backed by the existing synthetic Demo workspace, so students, chapters, questions, legacy feedback and precise counts/age are existing application fixtures. No live users, production database, credentials, or external calls were used. The desktop workflow keeps the existing class/navigation shell until the user enters the full-screen desk. The tablet/phone desk is single pane. The existing reading and exam graders preserve detail and actions the illustration does not show.

## Comparison and iterations

- **Typography and hierarchy:** established Georgia display face for the editorial headline, priority title and reading title; the shared system sans remains on metadata/actions. Display text and scannable label/body distinction survive narrower layouts. Text density is higher than the source to fit real title lengths and rubrics.
- **Layout and rhythm:** the priority surface places one yellow action in the navy hero, an authentic submission → grade/check → completion sequence at wide viewports and three next rows; the separate flat queue follows learner / submission / status / wait / action columns. The desk retains the source’s navy strip, blue left rail and white answer/review pane; the footer does not scroll off-screen. Mobile avoids separate rail overflow.
- **Palette and affordances:** exact Signal tokens #80B4E3, #0D2143, #FEDF17; pale text surfaces preserve contrast, small status marks always have text labels, and yellow is reserved for main actions rather than unrelated controls. CSS tokens are shared rather than sampled from variable generated-image gradients.
- **Assets and icons:** the mock has no photograph or illustration. Existing English Coach Studio lockup, official icon library, reading components and avatar controls remain live; nothing is flattened or recreated as a decorative screenshot.
- **Copy and states:** actual scope, names, chapters, subjective count, age, assignment details and waiting status replace illustrative placeholders. Search explicitly scopes to the current page. Filters, history, refresh failure and zero results remain legible. Grade advance stays disabled until eligible; the ready screenshot verifies the enabled yellow state without saving.

### Fixed P0–P2 findings

1. The first flat render had a disclosure row under every record and stacked search and filters below the header. Combined view initially exposed only a few rows. Disclosure now sits in the existing action cell, and search shares the desktop count/action row. The second comparison shows narrow lines and all eight fixture rows represented on the first screen.
2. At 1586 px, the original shell's expanded track control collided with the notification bell. The final capture uses the existing compact track dropdown at that width; tracks remain individually available. No controls overlap.
3. The initial desk repeated indistinguishable labels for different assignments from the same learner and could describe a partly graded historical result as complete. The final left rail includes the actual submission title; the pending right-pane badge shows remaining work ahead of historical feedback. The existing grading area preserves per-question controls rather than substituting the illustration's single mock question.
4. The pre-existing hover-open class dropdown intercepted Enter outside its own menu. Scope menu handlers to the focused menu/trigger and close on outside focus. The desktop smoke explicitly reproduces hover-open + focused grade row and tests ArrowDown/Enter/Escape in the class menu.
5. Switching between real submissions while an AI suggestion is pending must not apply the result to another learner or overwrite a newer typed draft. Lifecycle and draft revision guards were checked with a delayed Demo-only response: switching A→B and late completion left B unchanged; retyping on A while its response was pending preserved the newer text.

### Verification / residual polish

- `npm run typecheck` and Vite demo build passed. `python3 scripts/teacher_work_center_smoke.py <demo-dist>` passed at 320, 390 and 1586 px. It asserts one-column mobile versus two-pane desktop, 44 px priority target, exact Signal colors, scoped class and aggregate counts, search/filter drill-down, separate per-submission drafts, actual grader entry, keyboard/focus restoration and no unhandled page errors. Actual save-and-advance is covered by the shared Exam smoke.
- P3 only: reference uses roomier spacing, a compact top-only shell on the priority concept and one illustrative answer column. The adaptation deliberately retains the real workspace sidebar and existing question tools instead of sacrificing navigation or grading behavior. No pending P0/P1/P2 issues in the verified fixture workflow.
