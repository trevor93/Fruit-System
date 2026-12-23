#!/usr/bin/env bash
# Every check a push must pass, at the same time. The build runs `tsc` for the web app itself.
cd "$(dirname "$0")/.."
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
names=(shared functions lint test rls build demo)
cmds=("npm run typecheck -w @fruit/shared" "npx tsc -p netlify" "npm run lint" "npm run test" "npm run test:rls" "npm run build" "npm run build:demo")
pids=()
for i in "${!names[@]}"; do bash -c "${cmds[$i]}" >"$out/${names[$i]}" 2>&1 & pids+=($!); done
bad=0
for i in "${!names[@]}"; do
  if wait "${pids[$i]}"; then echo "PASS ${names[$i]}: $(grep -v '^$' "$out/${names[$i]}" | grep -E 'Tests |rls:|index-.*\.js|passed' | tail -1 | xargs)"; else echo "FAIL ${names[$i]}"; tail -40 "$out/${names[$i]}"; bad=1; fi
done
grep -rqE 'Neema Demo|Demo Traders' apps/web/dist && { echo "FAIL demo data in the client's build"; bad=1; }
exit $bad
