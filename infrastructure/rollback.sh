#!/usr/bin/env bash
# Puts an earlier release back. Takes seconds: nothing is built or uploaded. The database stays as it is; migrations
# only ever add things, so an earlier release works with it.
#
#   infrastructure/rollback.sh             shows the releases on the server
#   infrastructure/rollback.sh <release>   switches to one of them
source "$(dirname "$0")/common.sh"
connect "$SITE_USER"
LIVE="$(live_release)"
if [ $# -eq 0 ]; then
  as_site "ls -1t $SITE/releases" | while read -r release; do
    printf '%s %s  %s\n' "$([ "$release" = "$LIVE" ] && echo 'live  ' || echo '      ')" "$release" "$(git log -1 --format='%cs %s' "$release" 2>/dev/null || true)"
  done
  exit 0
fi
connect root
switch_to "$1"
wait_until_ready "$1" || fail "$1 does not start: look at journalctl -u $SITE_USER"
log "live: $1 (before: $LIVE)"
node infrastructure/verify.mjs "https://$DOMAIN" "$1"
