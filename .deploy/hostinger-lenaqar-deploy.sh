#!/usr/bin/env bash
# Runs ON the Hostinger VPS. Blue/green roll of lenaqar.com; no other app is touched.
#   TAG=<date>-<sha> bash hostinger-lenaqar-deploy.sh     inside the release folder GitHub uploaded
#                                                         (.github/workflows/deploy-hostinger.yml)
#   /opt/lenaai/deployer/lenaqar-deploy.sh rollback       back to the image that was live before
# Steps:
#   1. copy the finished package into lenaqar-web:<TAG> (nothing is compiled on this server)
#   2. start the INACTIVE color (blue=127.0.0.1:3010, green=127.0.0.1:3011)
#   3. health-check /api/version (must report the sha), wait for /api/ready (catalogue loaded), switch the nginx
#      upstream, verify through nginx, stop the old color
# If a check fails, the version that was live keeps running. Telegram gets the result.
set -Eeuo pipefail

ROOT=/opt/lenaai
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$ROOT/secrets/lenaqar.env"
COMPOSE="$ROOT/compose/docker-compose.lenaqar.yml"
STATE="$ROOT/lenaqar_active_color"
PREVIOUS="$ROOT/releases/lenaqar.previous"
UPSTREAM=/etc/nginx/conf.d/lenaqar_upstream.conf
SITE=/etc/nginx/sites-enabled/lenaqar
CERT=/etc/letsencrypt/live/lenaqar.com/fullchain.pem
MIN_DISK_MB=3000

if [ "${1:-}" = rollback ]; then
  IMAGE="$(cat "$PREVIOUS" 2>/dev/null)" || { echo "ERROR no earlier image is recorded"; exit 1; }
  TAG="${IMAGE#*:}"
else
  TAG="${TAG:?TAG is required, e.g. TAG=202611281200-abc1234}"
  IMAGE="lenaqar-web:$TAG"
fi
GIT_SHA="${TAG##*-}"

# GitHub reads this output over SSH. If that connection drops, the release still finishes, and its log stays here.
mkdir -p -m 700 "$ROOT/logs/deploys"
LOG="$ROOT/logs/deploys/lenaqar-website-$TAG.log"
install -m 600 /dev/null "$LOG"
exec > >(tee -p "$LOG") 2>&1

finish() {
  local code=$? state=LIVE
  [ "$code" = 0 ] || state=FAILED
  # A version that did not go live must not keep its memory.
  if [ "$code" != 0 ] && [ -n "${INACTIVE:-}" ] && [ "$(cat "$STATE" 2>/dev/null)" != "$INACTIVE" ]; then
    docker stop "lenaqar-web-$INACTIVE" >/dev/null 2>&1 || true
  fi
  case "$HERE" in "$ROOT"/incoming/*) rm -rf "$HERE" ;; esac
  PYTHONPATH="$ROOT/monitoring" python3 -c 'import sys; from perf_common import send_telegram; send_telegram(sys.argv[1])' \
    "[deploy] $state lenaqar-website $GIT_SHA (production)" || echo "WARN: Telegram message not sent"
}
trap finish EXIT

port_of() { case "$1" in blue) echo 3010 ;; green) echo 3011 ;; *) return 1 ;; esac; }
other_color() { case "$1" in blue) echo green ;; *) echo blue ;; esac; }
compose() { # compose <color> <image> <args...>
  local c="$1" img="$2"; shift 2
  LENAQAR_COLOR="$c" LENAQAR_HOST_PORT="$(port_of "$c")" LENAQAR_IMAGE="$img" \
    docker compose -p "lenaqar-$c" -f "$COMPOSE" "$@"
}

[ -f "$ENV_FILE" ] || { echo "ERROR missing $ENV_FILE"; exit 1; }
disk_mb="$(df -Pm "$ROOT" | awk 'NR==2 {print $4}')"
[ "${1:-}" = rollback ] || [ "$disk_mb" -ge "$MIN_DISK_MB" ] || { echo "ERROR only $disk_mb MB of disk free, a deploy needs $MIN_DISK_MB"; exit 1; }

# ---- 1. package ----
if [ "${1:-}" != rollback ]; then
  install -m 644 "$HERE/docker-compose.lenaqar.yml" "$COMPOSE"
  echo "==> package $IMAGE"
  docker build --cgroup-parent dockerbuild.slice --build-arg GIT_SHA="$GIT_SHA" \
    --build-arg BUILT_AT="$(date -u +%FT%TZ)" -t "$IMAGE" "$HERE"
fi

# One roll at a time, the other apps included: every roll rewrites nginx. Read the live color only after this line.
echo "==> wait for the deploy lock"
exec 9>"$ROOT/.deploy.lock"
flock -w 900 9 || { echo "ERROR another deploy holds $ROOT/.deploy.lock"; exit 1; }

ACTIVE="$(tr -d '[:space:]' <"$STATE" 2>/dev/null || true)"
case "$ACTIVE" in blue|green) ;; *) ACTIVE="" ;; esac
INACTIVE="$(other_color "${ACTIVE:-green}")"
PORT="$(port_of "$INACTIVE")"
OLD_IMAGE="$(docker inspect -f '{{.Config.Image}}' "lenaqar-web-${ACTIVE:-none}" 2>/dev/null || true)"
echo "Active=${ACTIVE:-none}  ->  deploying $IMAGE to $INACTIVE (:$PORT)"

# ---- 2. start inactive color ----
echo "==> start lenaqar-web-$INACTIVE"
compose "$INACTIVE" "$IMAGE" up -d --force-recreate --remove-orphans

# ---- 3. health-check: right build answering, home page renders ----
ok=0
for _ in $(seq 1 75); do
  if curl -fsS --max-time 5 "http://127.0.0.1:$PORT/api/version" | grep -q "\"sha\":\"$GIT_SHA\"" \
    && curl -fsS -o /dev/null --max-time 30 "http://127.0.0.1:$PORT/"; then
    ok=1; break
  fi
  sleep 2
done
if [ "$ok" != 1 ]; then
  echo "Health check FAILED - traffic NOT switched. ${ACTIVE:-nothing} is still live."
  docker logs --tail 80 "lenaqar-web-$INACTIVE" || true
  exit 1
fi
echo "health OK on :$PORT"

# ---- 3b. readiness: switch only once the new color holds the full catalogue,
#      so no visitor waits on its first ~35 s walk. API down -> deploy stops
#      here and the live color keeps serving. SKIP_CATALOG_READY=1 overrides.
if [ "${SKIP_CATALOG_READY:-0}" != 1 ]; then
  ready=0
  for _ in $(seq 1 36); do
    if curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/api/ready"; then ready=1; break; fi
    sleep 5
  done
  if [ "$ready" != 1 ]; then
    echo "Catalog not ready after 180 s - traffic NOT switched. ${ACTIVE:-nothing} is still live."
    curl -sS --max-time 5 "http://127.0.0.1:$PORT/api/ready" || true
    docker logs --tail 40 "lenaqar-web-$INACTIVE" || true
    exit 1
  fi
  echo "catalog ready on :$PORT: $(curl -sS --max-time 5 "http://127.0.0.1:$PORT/api/ready")"
fi

# ---- 4. switch nginx upstream ----
write_upstream() {
  local tmp; tmp="$(mktemp)"
  printf '# Generated by hostinger-lenaqar-deploy.sh - active color: %s\nupstream lenaqar_upstream {\n    server 127.0.0.1:%s;\n    keepalive 16;\n}\n' "$1" "$(port_of "$1")" >"$tmp"
  install -m 644 "$tmp" "$UPSTREAM"; rm -f "$tmp"
}
nginx_workers() { ps -C nginx -o pid=,cmd= | awk '/worker process/ {print $1}' | sort | tr '\n' ' '; }
reload_nginx() {
  local before; before="$(nginx_workers)"
  nginx -t -q || return 1
  systemctl reload nginx || return 1
  sleep 1
  if [ "$before" = "$(nginx_workers)" ]; then
    echo "nginx reload kept the previous workers; restarting nginx"
    systemctl restart nginx; sleep 1
  fi
}
prev_upstream="$(cat "$UPSTREAM" 2>/dev/null || true)"
echo "==> switch nginx -> $INACTIVE"
write_upstream "$INACTIVE"
if ! reload_nginx; then
  echo "nginx rejected the new upstream - restoring the previous file"
  if [ -n "$prev_upstream" ]; then printf '%s\n' "$prev_upstream" >"$UPSTREAM"; else rm -f "$UPSTREAM"; fi
  nginx -t -q && systemctl reload nginx
  exit 1
fi

# Through nginx, only once the lenaqar site is enabled (first deploy runs before it).
if [ -e "$SITE" ]; then
  sleep 2
  if [ -f "$CERT" ]; then
    check=(curl -fsS -o /dev/null --max-time 30 --resolve www.lenaqar.com:443:127.0.0.1 https://www.lenaqar.com/)
  else
    check=(curl -fsS -o /dev/null --max-time 30 -H 'Host: www.lenaqar.com' http://127.0.0.1/)
  fi
  if ! "${check[@]}"; then
    echo "Post-switch check FAILED"
    if [ -n "$ACTIVE" ]; then
      echo "rolling back to $ACTIVE"; write_upstream "$ACTIVE"; reload_nginx
    fi
    exit 1
  fi
  echo "post-switch check OK through nginx"
fi
echo "$INACTIVE" >"$STATE"
if [ -n "$OLD_IMAGE" ] && [ "$OLD_IMAGE" != "$IMAGE" ]; then
  mkdir -p "$ROOT/releases"
  echo "$OLD_IMAGE" >"$PREVIOUS"
fi

# ---- 5. stop the old color ----
if [ -n "$ACTIVE" ]; then
  echo "==> stop old color $ACTIVE"
  compose "$ACTIVE" "unused" stop || true
fi

# ---- 6. keep this script for a rollback, delete old images ----
if [ "${1:-}" != rollback ]; then install -m 755 "${BASH_SOURCE[0]}" "$ROOT/deployer/lenaqar-deploy.sh"; fi
"$ROOT/deployer/cleanup.sh" || echo "WARN: cleanup failed"
echo "DEPLOYED $IMAGE on $INACTIVE"
