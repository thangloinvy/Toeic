# Smoke failure checklist
- **`student_video_worksheet_smoke.py` fails `assert len(requests) == 0` with a `127.0.0.1:54321/rest/v1/<table>?...` URL:**
  A new PostgREST table query fires on `StudentHub` mount. Register a scoped synthetic route (`page.route(DB + '/rest/v1/<table>?**', ...)`) verifying `x-student-token == TOKEN` and `student_id == eq.<STUDENT>` rather than weakening the leak assertion.
- **`exam_smoke.py` fails JS budget (`< 250,000` gzip bytes):**
  Lazy-load heavy modules imported eagerly on `/student` sign-in.
- **`student_today_editorial_smoke.py` fails after intentional Student Today layout/heading updates:**
  Update selectors in `scripts/student_today_editorial_smoke.py` while keeping layout invariants (two-column alignment at `>= 768px`, no horizontal overflow, real cover `object-fit: contain`, broken-cover fallback).
- **`exam_smoke.py` fails inside `enter_demo()` with missing button/label in `TeacherGradingDesk`:**
  `scripts/exam_smoke.py` exercises `TeacherGradingDesk` before running exam flows. After renaming buttons/labels in `TeacherReadingGradingModal` or `TeacherGradingDesk`, run `grep -rn "<old label>" scripts/` across *all* scripts. When CI already passed the configured fixture assertions, run `PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/exam_smoke.py` (without `--configured-build`) against `dist` preview to verify quickly (~50s).
- **`teacher_lucian_patterns_smoke.py` drag assertion stays at `240` under `reduced_motion='reduce'`:**
  Global `src/styles/patterns.css` sets `transition-duration: 0.01ms !important` under `prefers-reduced-motion: reduce`, creating a phantom 1-frame CSS transition (`1e-05s`) that lets `bounding_box()` read a stale coordinate on loaded CI runners. Override animated layout containers with class-level `transition: none !important` inside `@media (prefers-reduced-motion: reduce)` and wait for `getBoundingClientRect().width` to settle before dragging.
- **`student_assignment_session_smoke.py` times out waiting for `Chưa tải được bài video`:**
  Trace RPC call counts: if `login_student_hub` fires twice on sign-in, the second mount clears `videoWorksheetError` and hits the `200 OK` branch (`login_calls > 1`). Check `src/App.tsx` for component-type swaps (e.g., `StudentEntry` vs `StudentHubWorkspace`) triggered when `saveStudentSessionSync()` updates session state.


## Local setup

Use `export PATH="$HOME/Library/pnpm/bin:$PATH"` for pnpm on this Mac. With manual preview, pass flags directly to `pnpm run preview --host 127.0.0.1 --port 4277 --strictPort`. Check for a port conflict before retrying. Do not stop an unrelated server. The runner uses the installed Vite binary directly and requires local Chrome.

For a CI mismatch compare `--plan --full` against `.github/workflows/ci-verify.yml`. Update the runner and run `python3 -B .agents/skills/ci-playwright-smoke-verify/scripts/test-runner.py` to confirm parity. Local checks use the installed Playwright version. CI currently pins 1.55.0.
