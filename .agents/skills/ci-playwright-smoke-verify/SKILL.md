---
name: ci-playwright-smoke-verify
description: >-
  Run and debug the project's 10 CI Playwright smoke commands locally and inspect
  GitHub Actions CI Verify & DB Typecheck runs without needing gh CLI. Use when
  modifying StudentHub, DailyGuidedSessionHeroCard, StudentExamPortal, video
  worksheets, teacher grading inbox, recovery screens, Supabase REST queries
  mounted on StudentHub, or when diagnosing CI workflow failures.
---

# CI Playwright Smoke & Workflow Verification Runbook

## When to Run
- After UI, routing, or copy changes in Student Today, Exam Portal/Result, Video Worksheets, Teacher Inbox, or Firefly Recovery.
- After adding any new `.from('<table>')` REST query that executes on `StudentHub` mount.
- Whenever `.github/workflows/ci-verify.yml` fails on GitHub Actions.

## 1. Local Environment Notes
- `pnpm`: `export PATH="$HOME/Library/pnpm/bin:$PATH"`
- Python with `playwright` installed (macOS): `/usr/local/opt/python@3.11/bin/python3.11` (default `python3` 3.14 does not have `playwright`).
- **Never** use `pnpm run preview -- --host ...`; always pass flags directly: `pnpm run preview --host 127.0.0.1 --port 4277 --strictPort`.

## 2. Run the Full CI Smoke Suite Locally

1. Run standard gates first:
   ```bash
   export PATH="$HOME/Library/pnpm/bin:$PATH"
   pnpm run typecheck && pnpm test && pnpm run build
   ```
2. Build the configured bundle into `/tmp/toeic-ci-configured-signin` and run all 10 CI smoke commands (matching `.github/workflows/ci-verify.yml`):
   ```bash
   export PATH="$HOME/Library/pnpm/bin:$PATH"
   PY=/usr/local/opt/python@3.11/bin/python3.11
   CFG_DIR=/tmp/toeic-ci-configured-signin
   rm -rf "$CFG_DIR"
   VITE_DIAGNOSTICS_PATH=/api/diagnostics \
     VITE_SUPABASE_URL=http://127.0.0.1:54321 \
     VITE_SUPABASE_ANON_KEY=local-fixture \
     ./node_modules/.bin/vite build --outDir "$CFG_DIR"

   pnpm run preview --host 127.0.0.1 --port 4277 --strictPort >/tmp/ci-preview.log 2>&1 &
   PREVIEW_PID=$!
   trap "kill $PREVIEW_PID 2>/dev/null || true; rm -rf $CFG_DIR" EXIT

   curl --retry 12 --retry-delay 1 --retry-connrefused -fsS http://127.0.0.1:4277/ -o /dev/null

   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/exam_smoke.py --check-submission-alert --configured-build "$CFG_DIR"
   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/teacher_video_worksheet_smoke.py dist
   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/teacher_work_center_smoke.py dist
   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/teacher_lucian_patterns_smoke.py dist
   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/student_video_worksheet_smoke.py "$CFG_DIR"
   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/student_video_worksheet_live_markdown_smoke.py "$CFG_DIR"
   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/student_firefly_recovery_smoke.py "$CFG_DIR"
   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/student_today_editorial_smoke.py "$CFG_DIR"
   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/student_today_editorial_smoke.py "$CFG_DIR" --check-ripple
   PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/student_assignment_session_smoke.py --build "$CFG_DIR"
   ```

## 3. Common Smoke Failure Checklist
- **`student_video_worksheet_smoke.py` fails `assert len(requests) == 0` with a `127.0.0.1:54321/rest/v1/<table>?...` URL:**
  A new PostgREST table query fires on `StudentHub` mount. Register a scoped synthetic route (`page.route(DB + '/rest/v1/<table>?**', ...)`) verifying `x-student-token == TOKEN` and `student_id == eq.<STUDENT>` rather than weakening the leak assertion.
- **`exam_smoke.py` fails JS budget (`< 250,000` gzip bytes):**
  Lazy-load heavy modules imported eagerly on `/student` sign-in.
- **`student_today_editorial_smoke.py` fails after intentional Student Today layout/heading updates:**
  Update selectors in `scripts/student_today_editorial_smoke.py` while keeping layout invariants (two-column alignment at `>= 768px`, no horizontal overflow, real cover `object-fit: contain`, broken-cover fallback).
- **When fixing any CI smoke failure, sweep the remaining CI smoke commands in one local pass** before pushing so hidden regressions don't surface one-by-one across multiple pushes (especially after UI refactors or `App.tsx`/`StudentHub.tsx` changes).
- **`exam_smoke.py` fails inside `enter_demo()` with missing button/label in `TeacherGradingDesk`:**
  `scripts/exam_smoke.py` exercises `TeacherGradingDesk` before running exam flows. After renaming buttons/labels in `TeacherReadingGradingModal` or `TeacherGradingDesk`, run `grep -rn "<old label>" scripts/` across *all* scripts. When CI already passed the configured fixture assertions, run `PYTHONDONTWRITEBYTECODE=1 "$PY" scripts/exam_smoke.py` (without `--configured-build`) against `dist` preview to verify quickly (~50s).
- **`teacher_lucian_patterns_smoke.py` drag assertion stays at `240` under `reduced_motion='reduce'`:**
  Global `src/styles/patterns.css` sets `transition-duration: 0.01ms !important` under `prefers-reduced-motion: reduce`, creating a phantom 1-frame CSS transition (`1e-05s`) that lets `bounding_box()` read a stale coordinate on loaded CI runners. Override animated layout containers with class-level `transition: none !important` inside `@media (prefers-reduced-motion: reduce)` and wait for `getBoundingClientRect().width` to settle before dragging.
- **`student_assignment_session_smoke.py` times out waiting for `Chưa tải được bài video`:**
  Trace RPC call counts: if `login_student_hub` fires twice on sign-in, the second mount clears `videoWorksheetError` and hits the `200 OK` branch (`login_calls > 1`). Check `src/App.tsx` for component-type swaps (e.g., `StudentEntry` vs `StudentHubWorkspace`) triggered when `saveStudentSessionSync()` updates session state.

## 4. Inspecting GitHub Actions Without `gh` CLI
The repository `thangloinvy/Toeic` is public, so failed steps and TypeScript annotations can be inspected via `curl` + `node`:
- Recent runs: `https://api.github.com/repos/thangloinvy/Toeic/actions/runs?per_page=10`
- Run jobs & step conclusions: `https://api.github.com/repos/thangloinvy/Toeic/actions/runs/<run_id>/jobs`
- Exact compiler/step failure annotations: `https://api.github.com/repos/thangloinvy/Toeic/check-runs/<job_id>/annotations`
- Keep request count low (unauthenticated GitHub API limit is 60 req/hr per IP).
