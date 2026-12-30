---
name: ci-playwright-smoke-verify
description: Select and run local Playwright smoke tests for TOEIC student and teacher workflows, diagnose failures, or inspect GitHub Actions CI Verify and DB Typecheck.
---

# Verify a workflow

Follow the project's verification rules separately. For a small change without browser impact, skip smoke. For a core flow, target 1–2 checks. From the repository root:

```sh
runner=.agents/skills/ci-playwright-smoke-verify/scripts/run-smoke.py
python3 "$runner" --files src/components/vocab/QuickAddVocabModal.tsx
python3 "$runner" --plan --changed
python3 "$runner" today ripple
```

Prefer explicit files in a mixed worktree. Review skipped paths and deferred checks. Use `--list` for scopes or [mapping](references/test-mapping.md) for gaps. A plan or unmatched change is not a passing test.

Use `--full` for the CI smoke suite after broad CI failures or on request. This excludes local-only checks. The runner builds fresh isolated fixtures and starts preview only when needed. Set `SMOKE_PYTHON` to override Python with Playwright.

On failure, inspect the short excerpt first. Search the saved log by assertion or error before reading more. Consult [troubleshooting](references/troubleshooting.md) only for relevant failures. Rerun the failing scope after a fix. Report checks run and gaps.

For remote runs only, see [GitHub Actions](references/github-actions.md).
