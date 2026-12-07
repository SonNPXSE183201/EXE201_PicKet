#!/usr/bin/env bash
# Deploy a release on the VPS from a source archive.
#
#   1. Back up the live compose.production.yml, deploy/Caddyfile, deploy/admin-worker/, env file
#      and the landing pages + launch-assets.
#   2. Validate the new compose (and the new Caddyfile inside the running caddy container).
#   3. Build picket-api, picket-web and picket-admin-worker images tagged <tag>, and render the
#      landing pages (apps/landing, pages-only mode in a node container without network) for the
#      APK that is live right now (apps/landing/dist/release.json).
#   4. Sync compose.production.yml, deploy/Caddyfile, deploy/admin-worker/ and the landing pages
#      + launch-assets into the live tree.
#   5. Switch: pin the three image tags in the env file, recreate api, web and admin-worker,
#      and gracefully `caddy reload` when the Caddyfile changed (caddy is never restarted).
#   6. Health-check; on any failure after the switch, restore every backed-up file, re-up the
#      old images, reload caddy if needed and exit non-zero.
#
# Never touched: secrets in deploy/.env.production (only the PICKET_*_IMAGE lines),
# deploy/secrets, deploy/backups, the published APK (apps/landing/dist/release.json and
# downloads/, owned by the admin "Phát hành APK" flow), volumes and the OCR services.
#
# Usage (on the server): deploy/release.sh <tag> <path-to-source.tar.gz>
# Used by .github/workflows/deploy-production.yml; safe to run by hand with the same arguments.
# PICKET_PRUNE=0 skips the old-image/build-cache cleanup after a successful deploy.
set -euo pipefail

TAG=${1:?release tag required}
ARCHIVE=${2:?source archive required}
[[ $TAG =~ ^[a-z0-9][a-z0-9.-]{2,80}$ ]] || { echo "bad tag: $TAG" >&2; exit 2; }

BASE=${PICKET_BASE:-/opt/picket}
RELEASE=$BASE/releases/$TAG
SRC=$RELEASE/source
BACKUP=$RELEASE/backup
ENV_FILE=$BASE/deploy/.env.production
LIVE_COMPOSE=$BASE/compose.production.yml
LIVE_CADDY=$BASE/deploy/Caddyfile
LIVE_WORKER=$BASE/deploy/admin-worker
HEALTH_ATTEMPTS=${PICKET_HEALTH_ATTEMPTS:-60}
WORKER_SETTLE_SECONDS=${PICKET_WORKER_SETTLE_SECONDS:-20}
KEEP_IMAGES=${PICKET_KEEP_IMAGES:-5}
PRUNE=${PICKET_PRUNE:-1}
LIVE_LANDING=$BASE/apps/landing/dist
LANDING_NODE_IMAGE=${PICKET_LANDING_NODE_IMAGE:-node:22-alpine}
LANDING_PAGES=(index.html privacy.html account-deletion.html terms.html)

API_IMAGE=picket-api:$TAG
WEB_IMAGE=picket-web:$TAG
WORKER_IMAGE=picket-admin-worker:$TAG

[[ -f $ARCHIVE ]] || { echo "source archive not found: $ARCHIVE" >&2; exit 2; }
for f in "$ENV_FILE" "$LIVE_COMPOSE" "$LIVE_CADDY"; do
  [[ -f $f ]] || { echo "live file missing: $f" >&2; exit 2; }
done

if command -v flock >/dev/null 2>&1; then
  exec 9>"$BASE/.release.lock"
  flock -n 9 || { echo "another release.sh is running" >&2; exit 3; }
fi

[[ -e $RELEASE/source ]] && { echo "release $TAG already exists" >&2; exit 3; }
mkdir -p "$SRC" "$BACKUP"
install -m 600 "$ARCHIVE" "$RELEASE/source.tar.gz"
tar -xzf "$RELEASE/source.tar.gz" -C "$SRC"
for f in compose.production.yml deploy/Caddyfile deploy/admin-worker/Dockerfile web/Dockerfile apps/api/Dockerfile; do
  [[ -f $SRC/$f ]] || { echo "source archive lacks $f" >&2; exit 2; }
done

# Directory sync: rsync when available, otherwise copy into a fresh sibling and swap it in.
# --checksum: rsync's default quick check skips files whose size and mtime match, which would
# keep stale worker code when a changed file happens to have the same size and timestamp.
sync_dir() {
  local from=$1 to=$2
  if command -v rsync >/dev/null 2>&1; then
    mkdir -p "$to"
    rsync -a --checksum --delete --exclude '__pycache__/' "$from/" "$to/"
  else
    local tmp="$to.sync.$$"
    rm -rf "$tmp"
    mkdir -p "$tmp"
    cp -a "$from/." "$tmp/"
    find "$tmp" -type d -name __pycache__ -prune -exec rm -rf {} +
    rm -rf "$to"
    mv "$tmp" "$to"
  fi
}
# Overwrite in place: `cp` onto an existing file keeps its inode, so the single-file bind mount
# ./deploy/Caddyfile:/etc/caddy/Caddyfile sees the new content (a rename would not).
copy_in_place() { cp -- "$1" "$2"; }
files_differ() { ! cmp -s "$1" "$2"; }
dirs_differ() { ! diff -rq -x __pycache__ "$1" "$2" >/dev/null 2>&1; }
env_get() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1; }
env_set() {
  if grep -q "^$1=" "$ENV_FILE"; then
    sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"
  else
    if [[ -s $ENV_FILE && -n $(tail -c 1 "$ENV_FILE") ]]; then echo >> "$ENV_FILE"; fi
    printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"
  fi
}

# 1. Back up the live configuration.
cp -p "$LIVE_COMPOSE" "$BACKUP/compose.production.yml"
cp -p "$LIVE_CADDY" "$BACKUP/Caddyfile"
WORKER_DIR_EXISTED=0
if [[ -d $LIVE_WORKER ]]; then
  WORKER_DIR_EXISTED=1
  sync_dir "$LIVE_WORKER" "$BACKUP/admin-worker"
fi
install -m 600 "$ENV_FILE" "$RELEASE/env.before"

# Landing: picketfinance.com is now the Cloudflare Worker in apps/landing (npm run deploy:worker), so
# the VPS copy is rendered only when PICKET_LANDING_ON_VPS=1 (rollback to the old Caddy landing).
LANDING=0
LANDING_CHANGED=0
LANDING_SYNCED=0
LANDING_ASSETS_EXISTED=0
LANDING_OUT=$RELEASE/landing
LANDING_MANIFEST=$RELEASE/landing-release.json
if [[ ${PICKET_LANDING_ON_VPS:-0} == 1 && -f $LIVE_LANDING/release.json && -f $SRC/apps/landing/scripts/build.mjs ]]; then
  LANDING=1
  mkdir -p "$BACKUP/landing"
  for page in "${LANDING_PAGES[@]}"; do
    if [[ -f $LIVE_LANDING/$page ]]; then cp -p -- "$LIVE_LANDING/$page" "$BACKUP/landing/$page"; fi
  done
  if [[ -d $LIVE_LANDING/launch-assets ]]; then
    LANDING_ASSETS_EXISTED=1
    sync_dir "$LIVE_LANDING/launch-assets" "$BACKUP/landing/launch-assets"
  fi
fi

OLD_API=$(env_get PICKET_API_IMAGE)
OLD_WEB=$(env_get PICKET_WEB_IMAGE)
OLD_WORKER=$(env_get PICKET_ADMIN_WORKER_IMAGE)

COMPOSE_CHANGED=0
CADDY_CHANGED=0
WORKER_CHANGED=0
files_differ "$SRC/compose.production.yml" "$LIVE_COMPOSE" && COMPOSE_CHANGED=1
files_differ "$SRC/deploy/Caddyfile" "$LIVE_CADDY" && CADDY_CHANGED=1
if (( ! WORKER_DIR_EXISTED )) || dirs_differ "$SRC/deploy/admin-worker" "$LIVE_WORKER"; then WORKER_CHANGED=1; fi

# The live tree is the project directory, so relative paths in either compose file resolve there.
NEW=(docker compose -p picket --project-directory "$BASE" --env-file "$ENV_FILE" -f "$SRC/compose.production.yml")
LIVE=(docker compose -p picket --project-directory "$BASE" --env-file "$ENV_FILE" -f "$LIVE_COMPOSE")

STATE=prepare   # prepare -> synced (live files changed) -> switched (containers changed) -> done
WORKER_WAS_RUNNING=0
WARNINGS=()
if [[ ${PICKET_LANDING_ON_VPS:-0} == 1 ]] && (( ! LANDING )); then
  WARNINGS+=("landing skipped: $LIVE_LANDING/release.json or apps/landing/scripts/build.mjs missing")
fi

# Render the landing pages for the release.json that is live now; release.json itself and
# downloads/ are never written here.
render_landing() {
  rm -rf "$LANDING_OUT"
  mkdir -p "$LANDING_OUT"
  cp -- "$LIVE_LANDING/release.json" "$LANDING_MANIFEST"
  docker run --rm --network none --user "$(id -u):$(id -g)" \
    -v "$SRC/apps/landing:/landing:ro" -v "$LANDING_MANIFEST:/release.json:ro" -v "$LANDING_OUT:/out" \
    -e PICKET_LANDING_PAGES_ONLY=1 -e PICKET_RELEASE_JSON=/release.json -e PICKET_LANDING_OUT=/out \
    "$LANDING_NODE_IMAGE" node /landing/scripts/build.mjs > "$RELEASE/landing-build.log" 2>&1
}
landing_differs() {
  local file
  while IFS= read -r -d '' file; do
    cmp -s "$file" "$LIVE_LANDING/${file#"$LANDING_OUT"/}" || return 0
  done < <(find "$LANDING_OUT" -type f -print0)
  return 1
}
# Assets first so a new page never references a missing file; each page is copied next to its
# target and renamed over it (new files inherit the directory's default ACL, so the admin-worker
# can keep rewriting them when an APK is published).
install_landing() {
  local from=$1 page
  if [[ -d $from/launch-assets ]]; then
    mkdir -p "$LIVE_LANDING/launch-assets"
    cp -R -- "$from/launch-assets/." "$LIVE_LANDING/launch-assets/"
  fi
  for page in "${LANDING_PAGES[@]}"; do
    [[ -f $from/$page ]] || continue
    cp -- "$from/$page" "$LIVE_LANDING/.$page.deploy"
    mv -f -- "$LIVE_LANDING/.$page.deploy" "$LIVE_LANDING/$page"
  done
}
# An APK published from the admin while this deploy runs rewrites release.json: render again
# for the new release so the pages never point at the previous APK.
sync_landing() {
  local attempt
  for attempt in 1 2 3; do
    install_landing "$LANDING_OUT"
    LANDING_SYNCED=1
    cmp -s "$LANDING_MANIFEST" "$LIVE_LANDING/release.json" && return 0
    echo "landing release.json changed during the deploy (APK published); rendering again"
    render_landing || return 1
  done
  return 1
}
restore_landing() {
  (( LANDING_SYNCED )) || return 0
  if ! cmp -s "$LANDING_MANIFEST" "$LIVE_LANDING/release.json"; then
    echo "  landing NOT restored: an APK was published during the deploy (pages already point at it)"
    return 0
  fi
  install_landing "$BACKUP/landing"
  local page
  for page in "${LANDING_PAGES[@]}"; do
    [[ -f $BACKUP/landing/$page ]] || rm -f -- "$LIVE_LANDING/$page"
  done
  if (( LANDING_ASSETS_EXISTED )); then
    sync_dir "$BACKUP/landing/launch-assets" "$LIVE_LANDING/launch-assets"
  else
    rm -rf "$LIVE_LANDING/launch-assets"
  fi
  echo "  restored landing pages and launch-assets"
}

restore_files() {
  copy_in_place "$BACKUP/compose.production.yml" "$LIVE_COMPOSE" && echo "  restored compose.production.yml"
  copy_in_place "$BACKUP/Caddyfile" "$LIVE_CADDY" && echo "  restored deploy/Caddyfile"
  if (( WORKER_DIR_EXISTED )); then
    sync_dir "$BACKUP/admin-worker" "$LIVE_WORKER" && echo "  restored deploy/admin-worker/"
  else
    rm -rf "$LIVE_WORKER" && echo "  removed deploy/admin-worker/ (did not exist before)"
  fi
  restore_landing
}

rollback() {
  set +e
  echo "ROLLBACK $TAG:"
  cp -- "$RELEASE/env.before" "$ENV_FILE" && echo "  restored env image tags api=${OLD_API:-default} web=${OLD_WEB:-default} admin-worker=${OLD_WORKER:-default}"
  restore_files
  "${LIVE[@]}" up -d --no-deps --no-build api web >/dev/null && echo "  re-upped api web with the old images"
  if (( WORKER_WAS_RUNNING )); then
    "${LIVE[@]}" --profile admin up -d --no-deps --no-build admin-worker >/dev/null && echo "  re-upped admin-worker with the old image"
  else
    "${LIVE[@]}" --profile admin stop admin-worker >/dev/null && echo "  stopped admin-worker (was not running before)"
  fi
  if (( CADDY_CHANGED )); then
    "${LIVE[@]}" exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null && echo "  reloaded caddy with the old Caddyfile"
  fi
  set -e
}

on_exit() {
  local rc=$?
  trap - EXIT
  if (( rc != 0 )); then
    case $STATE in
      synced) set +e; echo "RESTORE $TAG (containers untouched):"; restore_files ;;
      switched) rollback ;;
    esac
    echo "DEPLOY_FAILED $TAG (exit $rc)" >&2
  fi
  exit "$rc"
}
trap on_exit EXIT

fail() { local code=$1; shift; echo "$*" >&2; exit "$code"; }

# 2. Validate before anything live changes.
"${NEW[@]}" --profile admin config --quiet || fail 4 "new compose.production.yml does not validate with $ENV_FILE"
for svc in caddy ocr-provider ocr-worker; do
  old_hash=$("${LIVE[@]}" config --hash "$svc" 2>/dev/null || true)
  new_hash=$("${NEW[@]}" config --hash "$svc" 2>/dev/null || true)
  if [[ $old_hash != "$new_hash" ]]; then
    WARNINGS+=("$svc definition changed in compose; it is NOT recreated by release.sh (run 'up -d $svc' by hand)")
  fi
done
if (( CADDY_CHANGED )); then
  "${LIVE[@]}" exec -T caddy sh -c 'cat > /tmp/Caddyfile.candidate' < "$SRC/deploy/Caddyfile" \
    || fail 4 "cannot copy the new Caddyfile into the caddy container (is caddy running?)"
  "${LIVE[@]}" exec -T caddy caddy validate --config /tmp/Caddyfile.candidate --adapter caddyfile \
    > "$RELEASE/caddy-validate.log" 2>&1 || { tail -n 30 "$RELEASE/caddy-validate.log"; fail 4 "new Caddyfile is invalid"; }
fi

# 3. Build the three images from the release source.
cat > "$RELEASE/candidate.compose.yml" <<EOF
services:
  web:
    image: $WEB_IMAGE
    build:
      context: $SRC
      dockerfile: web/Dockerfile
  api:
    image: $API_IMAGE
    build:
      context: $SRC/apps/api
      dockerfile: Dockerfile
  admin-worker:
    image: $WORKER_IMAGE
    build:
      context: $SRC/deploy/admin-worker
      dockerfile: Dockerfile
EOF
BUILD=("${NEW[@]}" -f "$RELEASE/candidate.compose.yml" --profile admin)
build_image() {
  local svc=$1 code=$2 log="$RELEASE/build-$1.log"
  echo "building $svc ..."
  "${BUILD[@]}" build "$svc" > "$log" 2>&1 || { tail -n 60 "$log"; fail "$code" "build of $svc failed (log: $log)"; }
}
build_image api 5
build_image web 6
build_image admin-worker 6
if (( LANDING )); then
  echo "rendering landing pages ..."
  render_landing || { tail -n 30 "$RELEASE/landing-build.log"; fail 6 "landing render failed (log: $RELEASE/landing-build.log)"; }
  if landing_differs; then LANDING_CHANGED=1; fi
fi

if [[ -n $("${LIVE[@]}" --profile admin ps --status running -q admin-worker 2>/dev/null || true) ]]; then
  WORKER_WAS_RUNNING=1
fi

# 4. Sync the live configuration from the release source.
STATE=synced
(( COMPOSE_CHANGED )) && copy_in_place "$SRC/compose.production.yml" "$LIVE_COMPOSE"
(( CADDY_CHANGED )) && copy_in_place "$SRC/deploy/Caddyfile" "$LIVE_CADDY"
(( WORKER_CHANGED )) && sync_dir "$SRC/deploy/admin-worker" "$LIVE_WORKER"
if (( LANDING_CHANGED )); then
  sync_landing || { tail -n 30 "$RELEASE/landing-build.log"; fail 6 "landing sync failed"; }
fi
"${LIVE[@]}" --profile admin config --quiet || fail 4 "synced compose.production.yml does not validate"
if (( CADDY_CHANGED )); then
  cmp -s "$LIVE_CADDY" <("${LIVE[@]}" exec -T caddy cat /etc/caddy/Caddyfile) \
    || fail 4 "caddy does not see the synced Caddyfile (stale bind mount?); restart caddy by hand"
  "${LIVE[@]}" exec -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile \
    >> "$RELEASE/caddy-validate.log" 2>&1 || fail 4 "synced Caddyfile is invalid"
fi

# 5. Switch.
STATE=switched
env_set PICKET_API_IMAGE "$API_IMAGE"
env_set PICKET_WEB_IMAGE "$WEB_IMAGE"
env_set PICKET_ADMIN_WORKER_IMAGE "$WORKER_IMAGE"
SWITCHED_AT=$SECONDS
"${LIVE[@]}" up -d --no-deps --no-build api web || fail 7 "up api web failed"
"${LIVE[@]}" --profile admin up -d --no-deps --no-build admin-worker || fail 7 "up admin-worker failed"
if (( CADDY_CHANGED )); then
  "${LIVE[@]}" exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile || fail 7 "caddy reload failed"
fi

# 6. Health.
http_code() {
  local c
  c=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "$1" 2>/dev/null) || c=000
  echo "$c"
}
healthy=0
p= f= w= l=
for ((i = 0; i < HEALTH_ATTEMPTS; i++)); do
  p=$(http_code 'https://api.picketfinance.com/v1/releases/policy?channel=apk')
  f=$(http_code 'https://api.picketfinance.com/v1/forecast/settings')
  w=$(http_code 'https://app.picketfinance.com/register')
  l=$(http_code 'https://picketfinance.com/')
  if [[ $p == 200 && $f == 200 && $w == 200 && $l == 200 ]]; then healthy=1; break; fi
  sleep 2
done
(( healthy )) || fail 8 "health failed policy=$p forecast=$f web=$w landing=$l"

remaining=$((WORKER_SETTLE_SECONDS - (SECONDS - SWITCHED_AT)))
if (( remaining > 0 )); then sleep "$remaining"; fi
worker_id=$("${LIVE[@]}" --profile admin ps -q admin-worker || true)
[[ -n $worker_id ]] || fail 9 "admin-worker container not found"
worker_state=$(docker inspect --format '{{.State.Status}} {{.State.Restarting}} {{.RestartCount}}' "$worker_id" || true)
[[ $worker_state == "running false 0" ]] || fail 9 "admin-worker unhealthy (status/restarting/restart-count: ${worker_state:-unknown})"

STATE=done
docker inspect --format '{{.Name}} {{.Config.Image}} {{.State.Status}}' picket-api-1 picket-web-1 "$worker_id" || true

changed() { if (( $1 )); then echo "changed${2:-}"; else echo unchanged; fi; }
echo "DEPLOY_OK $TAG"
echo "  api:          ${OLD_API:-default} -> $API_IMAGE"
echo "  web:          ${OLD_WEB:-default} -> $WEB_IMAGE"
echo "  admin-worker: ${OLD_WORKER:-default} -> $WORKER_IMAGE"
echo "  compose.production.yml: $(changed "$COMPOSE_CHANGED")"
echo "  deploy/admin-worker/:   $(changed "$WORKER_CHANGED")"
echo "  deploy/Caddyfile:       $(changed "$CADDY_CHANGED" ' (caddy reloaded)')"
if (( LANDING )); then echo "  landing pages/assets:   $(changed "$LANDING_CHANGED")"; fi
for warning in ${WARNINGS[@]+"${WARNINGS[@]}"}; do echo "  WARNING: $warning"; done

# 7. Optional cleanup: keep the newest $KEEP_IMAGES tags per repo plus anything referenced.
prune_images() {
  set +e
  local in_use repo ref
  in_use=$(
    sed -n 's/^PICKET_[A-Z_]*_IMAGE=//p' "$ENV_FILE" "$RELEASE/env.before"
    docker ps -a --format '{{.Image}}'
  )
  for repo in picket-api picket-web picket-admin-worker; do
    docker image ls --format '{{.Repository}}:{{.Tag}}' "$repo" | grep -v ':<none>$' \
      | tail -n +"$((KEEP_IMAGES + 1))" | while read -r ref; do
        [[ -z $ref || $ref == *:local || $ref == *:latest ]] && continue
        grep -qxF -- "$ref" <<< "$in_use" && continue
        docker image rm "$ref" >/dev/null 2>&1 && echo "  pruned image $ref"
      done
  done
  docker builder prune -f --filter until=168h >/dev/null 2>&1 && echo "  pruned build cache older than 7 days"
  set -e
}
if [[ $PRUNE == 1 ]]; then
  echo "cleanup:"
  prune_images
fi
exit 0
