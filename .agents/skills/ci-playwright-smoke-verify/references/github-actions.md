# Inspecting GitHub Actions Without `gh` CLI
The repository `thangloinvy/Toeic` is public, so failed steps and TypeScript annotations can be inspected via `curl` + `node`:
- Recent runs: `https://api.github.com/repos/thangloinvy/Toeic/actions/runs?per_page=10`
- Run jobs & step conclusions: `https://api.github.com/repos/thangloinvy/Toeic/actions/runs/<run_id>/jobs`
- Exact compiler/step failure annotations: `https://api.github.com/repos/thangloinvy/Toeic/check-runs/<job_id>/annotations`
- Keep request count low (unauthenticated GitHub API limit is 60 req/hr per IP).
