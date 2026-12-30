# Choosing checks

Run `--list` for exact script names. `--plan` prints commands without building or starting Chrome.

- `--files PATH ...` accepts repo-relative paths (including src/) or absolute paths. Docs-only changes print SKIP. `--changed` uses tracked differences against HEAD plus untracked files. Neither inspects a commit range. For committed changes pass paths explicitly.
- Capture covers teacher selection, paraphrase and personal SRS cards. Include teacher-video if grading in video. Grading desk label changes also affect exam setup. Search scripts for old labels.
- Today checks navigation, task filters, swipes and layout. Ripple adds the animation case. StudentHub startup queries need student-video to check scoped requests.
- Reading imports TypeScript directly from Vite dev on 4726. Exam uses production preview on 4277. Both bind to loopback only. Inbox covers the teacher reading desk. Progress covers student period switching.
- Use explicit names to expand beyond the first two matches. If the runner has no match, inspect `scripts/*smoke.py` for a more specific test. Do not equate the CI suite with every script in the repo.
- Standard project gates remain separate. For major layouts include the project's Figma check. Set SMOKE_PYTHON to a Python 3.10+ interpreter with Playwright installed.
