#!/usr/bin/env bash
# Builds one commit and puts it live. When the site does not answer as it should afterwards, the previous release comes
# back by itself. Running games are saved before the switch and go on after it.
#
#   infrastructure/deploy.sh [commit, tag or branch]      default: main
source "$(dirname "$0")/common.sh"
KEEP=5
SHA="$(git rev-parse --verify "${1:-main}^{commit}")"
RELEASE="${SHA:0:12}"

# What is live must be findable in the repository.
git fetch --quiet origin || log "could not reach the repository, using what is known here"
[ -n "$(git branch -r --contains "$SHA")" ] || fail "$RELEASE is not pushed yet"
log "building $RELEASE: $(git log -1 --format=%s "$SHA")"

# From the commit itself, not from whatever is in the working folder.
mkdir "$WORK/source" "$WORK/release"
git archive "$SHA" | tar -x -C "$WORK/source"
# Every step reports its own failure: "set -e" does not count in a command that is followed by "||".
build() {
  cd "$WORK/source" || return 1
  npm ci --no-audit --no-fund --loglevel=error || return 1
  (npm run --silent typecheck && npm run --silent lint && npm run --silent test:unit) > "$WORK/check.txt" 2>&1 &
  local checks=$!
  npm run --silent build || return 1
  wait "$checks" || { cat "$WORK/check.txt"; return 1; }
}
(build) > "$WORK/build.txt" 2>&1 || { tail -40 "$WORK/build.txt" >&2; fail "the build or its checks failed, nothing was changed"; }

VERSION="$(node -p "require('$WORK/source/package.json').version")+$RELEASE"
OUT="$WORK/release"
cp "$WORK/source/apps/server/dist/server.mjs" "$WORK/source/apps/server/dist/server.mjs.map" "$OUT/"
cp -R "$WORK/source/apps/client/dist" "$OUT/client"
echo "APP_VERSION=$VERSION" > "$OUT/release.env"
(cd "$OUT/client" && find assets -type f | LC_ALL=C sort) > "$OUT/assets.txt"
(cd "$OUT" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 shasum -a 256) > "$WORK/files.sha256"
mv "$WORK/files.sha256" "$OUT/files.sha256"
COPYFILE_DISABLE=1 tar -C "$OUT" -czf "$WORK/release.tgz" .
log "built, checked and packed: version $VERSION, $(du -h "$WORK/release.tgz" | cut -f1 | tr -d ' ')"

connect root
connect "$SITE_USER"
PREVIOUS="$(live_release)"
as_site "set -e; cd $SITE/releases; rm -rf $RELEASE.part; mkdir $RELEASE.part; tar -xzf - -C $RELEASE.part; cd $RELEASE.part; sha256sum --quiet -c files.sha256" < "$WORK/release.tgz"
# Players who still have the previous version open must keep finding its pictures.
as_site bash -s -- "$SITE" "$RELEASE" "$PREVIOUS" <<'REMOTE'
set -euo pipefail
cd "$1/releases"
# Nothing is live yet before the first deployment; an empty argument does not survive the way here.
PREVIOUS="${3:-}"
if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$2" ] && [ -f "$PREVIOUS/assets.txt" ]; then
  while read -r file; do [ -e "$2.part/client/$file" ] || cp -p "$PREVIOUS/client/$file" "$2.part/client/$file"; done < "$PREVIOUS/assets.txt"
fi
if [ -d "$2" ]; then rm -rf "$2.old"; mv "$2" "$2.old"; fi
mv "$2.part" "$2"
rm -rf "$2.old"
REMOTE

if [ -n "$PREVIOUS" ]; then
  as_root "systemctl start $SITE_USER-backup.service" || fail "the backup before the change failed, nothing was changed"
  log "database backed up, and the backup restored on trial"
fi
switch_to "$RELEASE"
back() {
  if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$RELEASE" ]; then
    switch_to "$PREVIOUS"
    wait_until_ready "$PREVIOUS" || fail "$1, and $PREVIOUS does not start either: look at journalctl -u $SITE_USER"
    fail "$1; $PREVIOUS is live again"
  fi
  fail "$1, and there is no earlier release to go back to"
}
wait_until_ready "$RELEASE" || { as_root "journalctl -u $SITE_USER -n 30 --no-pager -o cat" >&2; back "the new version does not start"; }
log "live: $RELEASE (before: ${PREVIOUS:-nothing})"
node infrastructure/verify.mjs "https://$DOMAIN" "$VERSION" || back "the checks failed"

# Enough to go back to, without filling the disk. The live one always stays.
as_site "cd $SITE/releases && ls -1t | grep -vx '$RELEASE' | tail -n +$KEEP | while read -r old; do rm -rf \"./\$old\"; done"
log "done: https://$DOMAIN"
