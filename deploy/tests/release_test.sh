#!/usr/bin/env bash
# Offline tests for deploy/release.sh: runs it against a temporary /opt/picket tree with
# stub docker/curl/sleep on PATH that log every call. No Docker or network needed.
# Usage: bash deploy/tests/release_test.sh
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
RELEASE_SH=$ROOT/deploy/release.sh
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
FAILURES=0

# --- stubs -------------------------------------------------------------------------------
STUBS=$WORK/stubs
mkdir -p "$STUBS"
cat > "$STUBS/docker" <<'EOF'
#!/usr/bin/env bash
# Logs "docker <args>" and simulates success unless a STUB_* variable says otherwise.
echo "docker $*" >> "$STUB_LOG"
args=" $* "
if [[ $1 == run ]]; then
  # Landing render: write pages for the filename in the mounted release.json into the /out mount.
  [[ ${STUB_LANDING_FAIL:-0} == 1 ]] && { echo "render boom"; exit 1; }
  out= manifest= prev=
  for a in "$@"; do
    if [[ $prev == -v ]]; then
      case $a in
        *:/out) out=${a%:/out} ;;
        *:/release.json:ro) manifest=${a%:/release.json:ro} ;;
      esac
    fi
    prev=$a
  done
  name=$(sed -n 's/.*"filename": *"\([^"]*\)".*/\1/p' "$manifest")
  mkdir -p "$out/launch-assets"
  for p in index.html privacy.html account-deletion.html terms.html; do
    echo "page $p $name ${STUB_LANDING_VERSION:-v2}" > "$out/$p"
  done
  echo "asset ${STUB_LANDING_VERSION:-v2}" > "$out/launch-assets/app.js"
  # Simulate an admin APK publish landing between the first render and the sync.
  if [[ ${STUB_LANDING_RACE:-0} == 1 && ! -e $STUB_LOG.raced ]]; then
    touch "$STUB_LOG.raced"
    printf '{"filename": "picket-2.0.0-99.apk"}\n' > "$PICKET_BASE/apps/landing/dist/release.json"
  fi
  exit 0
fi
case $args in
  *" config --quiet "*) [[ ${STUB_CONFIG_FAIL:-0} == 1 ]] && { echo "invalid compose" >&2; exit 1; }; exit 0 ;;
  *" config --hash "*) echo "${*: -1} hash"; exit 0 ;;
  *" build "*) [[ " ${STUB_BUILD_FAIL:-} " == *" ${*: -1} "* ]] && { echo "build boom"; exit 1; }; exit 0 ;;
  *" exec -T caddy sh -c "*) cat > /dev/null; exit 0 ;;
  *" exec -T caddy cat /etc/caddy/Caddyfile "*) cat "$PICKET_BASE/deploy/Caddyfile"; exit 0 ;;
  *" caddy validate "*) [[ ${STUB_CADDY_INVALID:-0} == 1 ]] && { echo "bad caddyfile"; exit 1; }; exit 0 ;;
  *" caddy reload "*) exit 0 ;;
  *" ps --status running -q admin-worker "*) [[ ${STUB_WORKER_WAS_RUNNING:-1} == 1 ]] && echo worker123; exit 0 ;;
  *" ps -q admin-worker "*) echo worker123; exit 0 ;;
  *" up "*|*" stop "*) exit 0 ;;
  *" inspect --format {{.State.Status}}"*) echo "${STUB_WORKER_STATE:-running false 0}"; exit 0 ;;
  *" inspect "*) echo "/stub image running"; exit 0 ;;
  *" ps -a "*) echo "picket-api:in-use-old"; exit 0 ;;
  *" image ls "*)
    repo=${*: -1}
    printf '%s\n' "$repo:t9" "$repo:t8" "$repo:t7" "$repo:t6" "$repo:t5" "$repo:t4" "$repo:old-1" "$repo:local" "$repo:<none>"
    [[ $repo == picket-api ]] && echo "picket-api:in-use-old"
    exit 0 ;;
  *" image rm "*|*" builder prune "*) exit 0 ;;
esac
echo "unexpected docker call: $*" >&2
exit 1
EOF
cat > "$STUBS/curl" <<'EOF'
#!/usr/bin/env bash
echo "curl ${*: -1}" >> "$STUB_LOG"
printf '%s' "${STUB_HTTP_CODE:-200}"
EOF
cat > "$STUBS/sleep" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
chmod +x "$STUBS"/*

# --- fixtures ------------------------------------------------------------------------------
# make_case <name>: creates $WORK/<name>/{base,src,source.tar.gz}; the source differs from the
# live tree in compose, Caddyfile and admin-worker unless SAME_CADDY=1.
make_case() {
  local dir=$WORK/$1
  local base=$dir/base src=$dir/src
  mkdir -p "$base/deploy/admin-worker/__pycache__" "$base/deploy/secrets" "$base/deploy/backups" "$base/apps/landing/dist"
  printf 'services: {old: 1}\n' > "$base/compose.production.yml"
  printf 'old caddy\n' > "$base/deploy/Caddyfile"
  printf 'FROM old\n' > "$base/deploy/admin-worker/Dockerfile"
  printf 'old worker\n' > "$base/deploy/admin-worker/worker.py"
  printf 'removed later\n' > "$base/deploy/admin-worker/obsolete.py"
  printf 'cache\n' > "$base/deploy/admin-worker/__pycache__/worker.pyc"
  printf 'top secret\n' > "$base/deploy/secrets/play-reporting.json"
  printf 'backup\n' > "$base/deploy/backups/db.sql"
  mkdir -p "$base/apps/landing/dist/downloads" "$base/apps/landing/dist/launch-assets"
  printf 'landing\n' > "$base/apps/landing/dist/index.html"
  printf 'privacy\n' > "$base/apps/landing/dist/privacy.html"
  printf 'old asset\n' > "$base/apps/landing/dist/launch-assets/app.js"
  printf 'font\n' > "$base/apps/landing/dist/launch-assets/font.ttf"
  printf 'apk bytes\n' > "$base/apps/landing/dist/downloads/picket-1.4.2-41.apk"
  [[ ${NO_LANDING_RELEASE:-0} == 1 ]] || printf '{"filename": "picket-1.4.2-41.apk"}\n' > "$base/apps/landing/dist/release.json"
  {
    echo 'SUPABASE_SECRET_KEY=keep-me'
    echo 'PICKET_API_IMAGE=picket-api:prev'
    echo 'PICKET_WEB_IMAGE=picket-web:prev'
    [[ ${NO_WORKER_LINE:-0} == 1 ]] || echo 'PICKET_ADMIN_WORKER_IMAGE=picket-admin-worker:prev'
    printf 'LAST_LINE=no-newline'
  } > "$base/deploy/.env.production"

  mkdir -p "$src/deploy/admin-worker" "$src/web" "$src/apps/api" "$src/apps/landing/scripts"
  printf '// build\n' > "$src/apps/landing/scripts/build.mjs"
  printf 'services: {new: 1}\n' > "$src/compose.production.yml"
  if [[ ${SAME_CADDY:-0} == 1 ]]; then cp "$base/deploy/Caddyfile" "$src/deploy/Caddyfile"; else printf 'new caddy\n' > "$src/deploy/Caddyfile"; fi
  printf 'FROM new\n' > "$src/deploy/admin-worker/Dockerfile"
  printf 'new worker\n' > "$src/deploy/admin-worker/worker.py"
  printf 'FROM web\n' > "$src/web/Dockerfile"
  printf 'FROM api\n' > "$src/apps/api/Dockerfile"
  tar -czf "$dir/source.tar.gz" -C "$src" .
  cp -a "$base" "$dir/snapshot"
}

# run_case <name> <tag> [VAR=value ...]: runs release.sh, storing the exit code in RC.
run_case() {
  local name=$1 tag=$2
  shift 2
  local dir=$WORK/$name
  : > "$dir/calls.log"
  set +e
  env PATH="$STUBS:$PATH" PICKET_BASE="$dir/base" STUB_LOG="$dir/calls.log" \
    PICKET_HEALTH_ATTEMPTS=3 PICKET_LANDING_ON_VPS=1 "$@" bash "$RELEASE_SH" "$tag" "$dir/source.tar.gz" > "$dir/out.log" 2>&1
  RC=$?
  set -e
}

check() { # check <description> <command...>
  local desc=$1
  shift
  if "$@"; then echo "  ok   $desc"; else echo "  FAIL $desc"; FAILURES=$((FAILURES + 1)); fi
}
calls() { cat "$WORK/$CASE/calls.log"; }
has_call() { calls | grep -qF -- "$1"; }
count_calls() { calls | grep -cF -- "$1" || true; }
line_of() { calls | grep -nF -- "$1" | head -n 1 | cut -d: -f1; }
before() { local a b; a=$(line_of "$1"); b=$(line_of "$2"); [[ -n $a && -n $b && $a -lt $b ]]; }
live_matches_snapshot() {
  local d=$WORK/$CASE
  diff -r "$d/snapshot" "$d/base" -x releases -x .release.lock -x __pycache__ > /dev/null
}
landing() { cat "$WORK/$CASE/base/apps/landing/dist/$1"; }
same() { cmp -s "$1" "$2"; }
env_has() { grep -qxF -- "$1" "$WORK/$CASE/base/deploy/.env.production"; }

# --- 1. happy path ------------------------------------------------------------------------
CASE=happy
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300000-abcdef12
B=$WORK/$CASE/base S=$WORK/$CASE/src
check "exit 0" test "$RC" -eq 0
check "prints DEPLOY_OK and summary" grep -q 'DEPLOY_OK main-202611300000-abcdef12' "$WORK/$CASE/out.log"
check "summary says Caddyfile changed" grep -q 'deploy/Caddyfile: *changed (caddy reloaded)' "$WORK/$CASE/out.log"
check "compose synced" same "$S/compose.production.yml" "$B/compose.production.yml"
check "Caddyfile synced" same "$S/deploy/Caddyfile" "$B/deploy/Caddyfile"
check "admin-worker synced" same "$S/deploy/admin-worker/worker.py" "$B/deploy/admin-worker/worker.py"
check "obsolete worker file deleted" test ! -e "$B/deploy/admin-worker/obsolete.py"
check "backups kept" same "$WORK/$CASE/snapshot/deploy/Caddyfile" "$B/releases/main-202611300000-abcdef12/backup/Caddyfile"
check "env api tag" env_has 'PICKET_API_IMAGE=picket-api:main-202611300000-abcdef12'
check "env web tag" env_has 'PICKET_WEB_IMAGE=picket-web:main-202611300000-abcdef12'
check "env worker tag" env_has 'PICKET_ADMIN_WORKER_IMAGE=picket-admin-worker:main-202611300000-abcdef12'
check "env secrets untouched" env_has 'SUPABASE_SECRET_KEY=keep-me'
check "secrets/backups/landing untouched" diff -r "$WORK/$CASE/snapshot/deploy/secrets" "$B/deploy/secrets"
check "landing pages rendered for the live APK" test "$(landing index.html)" = "page index.html picket-1.4.2-41.apk v2"
check "all four landing pages synced" test "$(landing terms.html)" = "page terms.html picket-1.4.2-41.apk v2"
check "landing assets synced" test "$(landing launch-assets/app.js)" = "asset v2"
check "unrelated landing asset kept" test "$(landing launch-assets/font.ttf)" = "font"
check "landing release.json untouched" same "$WORK/$CASE/snapshot/apps/landing/dist/release.json" "$B/apps/landing/dist/release.json"
check "published APK untouched" diff -r "$WORK/$CASE/snapshot/apps/landing/dist/downloads" "$B/apps/landing/dist/downloads"
check "no temp page files left" bash -c "! ls -A '$B/apps/landing/dist' | grep -q '\.deploy$'"
check "landing backup kept" test "$(cat "$B/releases/main-202611300000-abcdef12/backup/landing/index.html")" = "landing"
check "landing rendered offline in node, pages only" bash -c "grep -q 'docker run --rm --network none .*PICKET_LANDING_PAGES_ONLY=1.* node:22-alpine node /landing/scripts/build.mjs' '$WORK/$CASE/calls.log'"
check "landing rendered before switch" before 'docker run' 'up -d --no-deps --no-build api web'
check "landing health checked" has_call 'curl https://picketfinance.com/'
check "summary says landing changed" grep -q 'landing pages/assets: *changed' "$WORK/$CASE/out.log"
check "config validated before builds" before 'config --quiet' ' build api'
check "new Caddyfile validated before builds" before 'caddy validate --config /tmp/Caddyfile.candidate' ' build api'
check "builds api, web, admin-worker" bash -c "grep -q ' build api$' '$WORK/$CASE/calls.log' && grep -q ' build web$' '$WORK/$CASE/calls.log' && grep -q ' build admin-worker$' '$WORK/$CASE/calls.log'"
check "builds before switch" before ' build admin-worker' 'up -d --no-deps --no-build api web'
check "up api web" has_call 'up -d --no-deps --no-build api web'
check "up admin-worker with profile" has_call '--profile admin up -d --no-deps --no-build admin-worker'
check "caddy reloaded once" test "$(count_calls 'caddy reload')" -eq 1
check "caddy never restarted" bash -c "! grep -qE 'restart|up .*caddy' '$WORK/$CASE/calls.log'"
check "health checked" has_call 'curl https://app.picketfinance.com/register'
check "worker state inspected" has_call 'inspect --format {{.State.Status}}'
check "prune keeps in-use image" bash -c "! grep -q 'image rm picket-api:in-use-old' '$WORK/$CASE/calls.log'"
check "prune never removes local tag" bash -c "! grep -q 'image rm .*:local' '$WORK/$CASE/calls.log'"
check "prune removes old tag" has_call 'image rm picket-api:old-1'
check "build cache pruned" has_call 'builder prune -f --filter until=168h'
check "rerun with same tag refused" bash -c "env PATH='$STUBS:$PATH' PICKET_BASE='$B' STUB_LOG=/dev/null bash '$RELEASE_SH' main-202611300000-abcdef12 '$WORK/$CASE/source.tar.gz' >/dev/null 2>&1; test \$? -eq 3"

# --- 2. compose validation failure ----------------------------------------------------------
CASE=config-fail
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300001-abcdef12 STUB_CONFIG_FAIL=1
check "exit non-zero" test "$RC" -ne 0
check "live tree untouched (compose, Caddyfile, worker, env)" live_matches_snapshot
check "no builds" bash -c "! grep -q ' build ' '$WORK/$CASE/calls.log'"
check "no up/reload" bash -c "! grep -qE ' up |caddy reload' '$WORK/$CASE/calls.log'"

# --- 3. invalid Caddyfile -------------------------------------------------------------------
CASE=caddy-invalid
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300002-abcdef12 STUB_CADDY_INVALID=1
check "exit non-zero" test "$RC" -ne 0
check "live tree untouched" live_matches_snapshot
check "no up/reload" bash -c "! grep -qE ' up |caddy reload' '$WORK/$CASE/calls.log'"

# --- 4. build failure -------------------------------------------------------------------------
CASE=build-fail
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300003-abcdef12 STUB_BUILD_FAIL=admin-worker
check "exit non-zero" test "$RC" -ne 0
check "live tree untouched" live_matches_snapshot
check "build log tail printed" grep -q 'build boom' "$WORK/$CASE/out.log"

# --- 5. health failure with changed Caddyfile -> full rollback --------------------------------
CASE=health-fail
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300004-abcdef12 STUB_HTTP_CODE=502
check "exit 8" test "$RC" -eq 8
check "live tree restored (compose, Caddyfile, worker, env)" live_matches_snapshot
check "api/web re-upped twice (switch + rollback)" test "$(count_calls 'up -d --no-deps --no-build api web')" -eq 2
check "admin-worker re-upped twice" test "$(count_calls '--profile admin up -d --no-deps --no-build admin-worker')" -eq 2
check "caddy reloaded on switch and rollback" test "$(count_calls 'caddy reload')" -eq 2
check "rollback report printed" grep -q 'restored deploy/Caddyfile' "$WORK/$CASE/out.log"
check "no prune after failure" bash -c "! grep -q 'builder prune' '$WORK/$CASE/calls.log'"

# --- 6. health failure, Caddyfile unchanged -> no caddy reload -------------------------------
CASE=health-fail-same-caddy
echo "case: $CASE"
SAME_CADDY=1 make_case "$CASE"
run_case "$CASE" main-202611300005-abcdef12 STUB_HTTP_CODE=000
check "exit 8" test "$RC" -eq 8
check "live tree restored" live_matches_snapshot
check "caddy never validated or reloaded" bash -c "! grep -qE 'caddy (reload|validate)' '$WORK/$CASE/calls.log'"

# --- 7. admin-worker crash-looping -> rollback; worker not running before -> stopped ----------
CASE=worker-restarting
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300006-abcdef12 STUB_WORKER_STATE='restarting true 3' STUB_WORKER_WAS_RUNNING=0
check "exit 9" test "$RC" -eq 9
check "live tree restored" live_matches_snapshot
check "admin-worker stopped on rollback" has_call '--profile admin stop admin-worker'

# --- 8. env without PICKET_ADMIN_WORKER_IMAGE gets the line appended --------------------------
CASE=env-append
echo "case: $CASE"
NO_WORKER_LINE=1 make_case "$CASE"
run_case "$CASE" main-202611300007-abcdef12 PICKET_PRUNE=0
check "exit 0" test "$RC" -eq 0
check "worker line appended" env_has 'PICKET_ADMIN_WORKER_IMAGE=picket-admin-worker:main-202611300007-abcdef12'
check "last line kept intact" env_has 'LAST_LINE=no-newline'
check "no prune when PICKET_PRUNE=0" bash -c "! grep -q 'builder prune' '$WORK/$CASE/calls.log'"

# --- 9. landing render failure -> nothing live changes ---------------------------------------
CASE=landing-render-fail
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300008-abcdef12 STUB_LANDING_FAIL=1
check "exit 6" test "$RC" -eq 6
check "live tree untouched" live_matches_snapshot
check "render log tail printed" grep -q 'render boom' "$WORK/$CASE/out.log"
check "no up/reload" bash -c "! grep -qE ' up |caddy reload' '$WORK/$CASE/calls.log'"

# --- 10. health failure -> landing restored exactly -------------------------------------------
CASE=landing-health-fail
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300009-abcdef12 STUB_HTTP_CODE=502
check "exit 8" test "$RC" -eq 8
check "landing (pages, assets) restored with the rest" live_matches_snapshot
check "restore reported" grep -q 'restored landing pages and launch-assets' "$WORK/$CASE/out.log"

# --- 11. APK published during the deploy -> pages rendered again for the new release -----------
CASE=landing-race
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300010-abcdef12 STUB_LANDING_RACE=1 PICKET_PRUNE=0
check "exit 0" test "$RC" -eq 0
check "rendered twice" test "$(count_calls 'docker run')" -eq 2
check "pages point at the newly published APK" test "$(landing index.html)" = "page index.html picket-2.0.0-99.apk v2"
check "new release.json kept" grep -q 'picket-2.0.0-99.apk' "$WORK/$CASE/base/apps/landing/dist/release.json"

# --- 12. landing already up to date -> nothing copied -----------------------------------------
CASE=landing-unchanged
echo "case: $CASE"
make_case "$CASE"
D=$WORK/$CASE/base/apps/landing/dist
for p in index.html privacy.html account-deletion.html terms.html; do echo "page $p picket-1.4.2-41.apk v2" > "$D/$p"; done
echo "asset v2" > "$D/launch-assets/app.js"
touch -d '2001-01-01' "$D/index.html"
run_case "$CASE" main-202611300011-abcdef12 PICKET_PRUNE=0
check "exit 0" test "$RC" -eq 0
check "summary says landing unchanged" grep -q 'landing pages/assets: *unchanged' "$WORK/$CASE/out.log"
check "page not rewritten" test "$(date -r "$D/index.html" +%Y)" = 2001

# --- 13. no live release.json -> landing skipped with a warning --------------------------------
CASE=landing-missing
echo "case: $CASE"
NO_LANDING_RELEASE=1 make_case "$CASE"
run_case "$CASE" main-202611300012-abcdef12 PICKET_PRUNE=0
check "exit 0" test "$RC" -eq 0
check "landing untouched" diff -r "$WORK/$CASE/snapshot/apps/landing/dist" "$WORK/$CASE/base/apps/landing/dist"
check "no render" bash -c "! grep -q 'docker run' '$WORK/$CASE/calls.log'"
check "warning printed" grep -q 'WARNING: landing skipped' "$WORK/$CASE/out.log"

# --- landing on the Cloudflare Worker (default): the VPS copy is never rendered or touched ---
CASE=landing-worker
echo "case: $CASE"
make_case "$CASE"
run_case "$CASE" main-202611300013-abcdef12 PICKET_PRUNE=0 PICKET_LANDING_ON_VPS=0
check "exit 0" test "$RC" -eq 0
check "landing untouched" diff -r "$WORK/$CASE/snapshot/apps/landing/dist" "$WORK/$CASE/base/apps/landing/dist"
check "no render" bash -c "! grep -q 'docker run' '$WORK/$CASE/calls.log'"
check "no landing warning" bash -c "! grep -q 'landing skipped' '$WORK/$CASE/out.log'"

if ((FAILURES)); then
  echo "$FAILURES check(s) failed"
  exit 1
fi
echo "all release.sh checks passed"
