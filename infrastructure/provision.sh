#!/usr/bin/env bash
# Sets up everything the game needs on the server: a CloudPanel site with a user of its own, a database, the service,
# nightly backups, the web server configuration and a certificate. Safe to run again. It changes this project only,
# makes a backup first, and compares every other site and service before and after.
#
#   infrastructure/provision.sh          needs root on the server, by SSH key
source "$(dirname "$0")/common.sh"
KEY="${DEPLOY_KEY:-$HOME/.ssh/id_ed25519.pub}"
[ -f "$KEY" ] || fail "no public key at $KEY"

connect root
COPYFILE_DISABLE=1 tar -C infrastructure/server -czf "$WORK/server.tgz" .
FOLDER="$(as_root 'mktemp -d /root/dough-provision.XXXXXX')"
as_root "tar -xzf - -C '$FOLDER'" < "$WORK/server.tgz"
STATUS=0
as_root "bash '$FOLDER/provision.sh' '$DOMAIN' '$SITE_USER' '$APP_PORT' '$(awk '{print $1, $2}' "$KEY")'" </dev/null || STATUS=$?
as_root "rm -rf '$FOLDER'"
exit "$STATUS"
