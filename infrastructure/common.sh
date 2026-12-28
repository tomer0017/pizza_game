# Shared by the scripts in this folder. Not run on its own.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -f infrastructure/deploy.env ] || { echo "infrastructure/deploy.env is missing: copy deploy.env.example and fill it in" >&2; exit 1; }
# shellcheck source=/dev/null
source infrastructure/deploy.env
: "${SERVER:?}" "${DOMAIN:?}" "${SITE_USER:?}" "${APP_PORT:?}"
SITE="/home/$SITE_USER/htdocs/$DOMAIN"

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
fail() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }

# The Node version of .nvmrc, whatever this terminal happens to use.
NODE_MAJOR="$(tr -dc '0-9.' < .nvmrc | cut -d. -f1)"
if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)" != "$NODE_MAJOR" ]; then
  NEWEST="$(ls -d "$HOME/.nvm/versions/node/v$NODE_MAJOR."* 2>/dev/null | sort -V | tail -1 || true)"
  [ -n "$NEWEST" ] || fail "Node $NODE_MAJOR is needed: nvm install"
  PATH="$NEWEST/bin:$PATH"
fi

# Short on purpose: the address of an SSH socket may not be longer than about 100 characters.
WORK="$(mktemp -d /tmp/dough.XXXXXX)"
# One connection for everything that follows: faster, and one place to retry a network that drops new ones.
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15 -o ControlMaster=auto -o ControlPersist=120 -o "ControlPath=$WORK/ssh-%C")
trap 'for u in root "$SITE_USER"; do "${SSH[@]}" -O exit "$u@$SERVER" 2>/dev/null || true; done; rm -rf "$WORK"' EXIT

connect() {
  local who="$1@$SERVER"
  for try in 1 2 3 4 5 6; do
    "${SSH[@]}" "$who" true 2>/dev/null && return 0
    log "no answer from the server yet (try $try of 6)"; sleep 10
  done
  fail "cannot connect as $1"
}
as_root() { "${SSH[@]}" "root@$SERVER" "$@"; }
as_site() { "${SSH[@]}" "$SITE_USER@$SERVER" "$@"; }

live_release() { as_site "basename \"\$(readlink $SITE/current 2>/dev/null || true)\""; }

# Points the site at a release and starts it. Running games are saved when the old one stops and go on in the new one.
switch_to() {
  as_site bash -s -- "$SITE" "$1" <<'REMOTE'
set -euo pipefail
cd "$1"
[ -f "releases/$2/server.mjs" ] || { echo "there is no release $2" >&2; exit 1; }
ln -sfn "releases/$2" current.next
mv -T current.next current
REMOTE
  as_root "systemctl restart $SITE_USER.service"
}

# The server answers, has its database, and is the version it should be.
wait_until_ready() {
  as_root bash -s -- "$APP_PORT" "$1" <<'REMOTE'
for _ in $(seq 40); do
  if curl -fsS -m 3 "http://127.0.0.1:$1/api/ready" >/dev/null 2>&1 && curl -fsS -m 3 "http://127.0.0.1:$1/api/health" 2>/dev/null | grep -qF "$2"; then exit 0; fi
  sleep 0.5
done
exit 1
REMOTE
}
