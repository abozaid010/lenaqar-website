#!/usr/bin/env bash
# Deploy lenaqar.com (production). GitHub builds it and sends the package to the Hostinger VPS: docs/hostinger-deploy.md
#
#   npm run deploy                 # run the GitHub deploy of main again, and wait until it is live
#   npm run deploy -- --rollback   # back to the version that was live before (seconds)
#   npm run deploy -- --status     # show what is live (sha, build time, color)
#
# Env overrides: LENAQAR_VPS (default root@76.13.144.250),
#                LENAQAR_VPS_KEY (default ~/workspace/LENAAI-Agent/migration/id_hostinger_lenaai)
set -Eeuo pipefail

SITE="https://www.lenaqar.com"
VPS="${LENAQAR_VPS:-root@76.13.144.250}"
KEY="${LENAQAR_VPS_KEY:-$HOME/workspace/LENAAI-Agent/migration/id_hostinger_lenaai}"
cd "$(dirname "${BASH_SOURCE[0]}")/.."

ssh_vps() { ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 "$VPS" "$@"; }
status() { curl -fsS --max-time 15 "$SITE/api/version"; echo; }

case "${1:-}" in
  "")
    gh workflow run deploy-hostinger.yml --ref main
    sleep 5
    gh run watch --exit-status "$(gh run list -w deploy-hostinger.yml -L 1 --json databaseId -q '.[0].databaseId')"
    status
    ;;
  --rollback) ssh_vps /opt/lenaai/deployer/lenaqar-deploy.sh rollback; status ;;
  --status)
    status
    ssh_vps 'echo "color: $(cat /opt/lenaai/lenaqar_active_color)"; docker ps --filter name=lenaqar-web --format "{{.Names}}  {{.Image}}  {{.Status}}"'
    ;;
  -h|--help) sed -n '2,10p' "$0" ;;
  *) echo "unknown option: $1 (see --help)" >&2; exit 1 ;;
esac
