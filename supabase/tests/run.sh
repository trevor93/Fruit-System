#!/usr/bin/env bash
# Runs the migrations and the row-level-security tests on an empty Postgres: PGTEST_URL (CI), or a temporary cluster
# started here and removed afterwards. Never points at a real project.
set -euo pipefail
cd "$(dirname "$0")/../.."
shopt -s nullglob
migrations=(supabase/migrations/*.sql)
[ ${#migrations[@]} -gt 0 ] || { echo "rls: no migrations yet"; exit 0; }
if [ -z "${PGTEST_URL:-}" ]; then
  bin=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
  tmp=$(mktemp -d); chmod 755 "$tmp"
  as() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
  [ "$(id -u)" = 0 ] && chown postgres "$tmp"
  stop() { as "$bin/pg_ctl -D $tmp/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$tmp"; }
  trap stop EXIT
  as "$bin/initdb -D $tmp/data -A trust -U postgres" >/dev/null
  as "$bin/pg_ctl -D $tmp/data -o '-k $tmp -c listen_addresses= -c fsync=off' -w -l $tmp/log start" >/dev/null
  PGTEST_URL="postgresql://postgres@/postgres?host=$tmp"
  PATH="$bin:$PATH"
fi
run() { psql "$PGTEST_URL" -v ON_ERROR_STOP=1 -q -X -f "$1" 2>&1 | grep -v '^NOTICE\|: NOTICE:.*\(does not exist, skipping\|already exists, skipping\)' || true; return "${PIPESTATUS[0]}"; }
run supabase/tests/stand-in.sql
run supabase/naim/001_framework.sql
for f in "${migrations[@]}"; do run "$f"; done
for f in "${migrations[@]}"; do run "$f"; done   # a second run must change nothing and must not fail
for f in supabase/tests/*_test.sql; do run "$f"; echo "rls: $(basename "$f") passed"; done
