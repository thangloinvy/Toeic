#!/usr/bin/env bash
# Only the disposable local database belongs here. Keep each test's exit code
# and annotate the first PostgreSQL error without printing connection details.
set -euo pipefail
log=$(mktemp)
trap 'rm -f "$log"' EXIT

run_check() {
  if [[ $1 == supabase ]]; then
    shift
    supabase "$@"
  else
    docker exec -i supabase_db_toeic-1on1-coach psql -X -U postgres -d postgres \
      -v ON_ERROR_STOP=1 -f - < "$1"
  fi
}

run_check "$@" 2>&1 | tee "$log" || {
  status=$?
  message=$(grep -m1 -E 'ERROR:|FATAL:' "$log" | cut -c1-250 || true)
  if [[ -n $message ]]; then
    printf '::error title=Local PostgreSQL::%s\n' "${message//%/%25}"
  fi
  exit "$status"
}
