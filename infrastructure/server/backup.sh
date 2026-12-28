#!/usr/bin/env bash
# Writes the database to a file and proves that the file can be restored. Runs as the user "postgres".
#   backup.sh <database> [days to keep, default 14]
set -euo pipefail
DB="$1" KEEP="${2:-14}"
FOLDER="/var/backups/$DB"
FILE="$FOLDER/$DB-$(date -u +%Y%m%dT%H%M%SZ).dump"
TRIAL="${DB}_restore_trial"
cd "$FOLDER"

tidy() { rm -f "$FILE.part"; dropdb --if-exists --force "$TRIAL"; }
trap tidy EXIT
tables() { psql -X -qAt -d "$1" -c "select relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where relkind = 'r' and nspname = 'public' order by 1"; }
rows() { psql -X -qAt -d "$1" -c "select string_agg(t || ' ' || n, ', ' order by t) from (select relname as t, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', nspname, relname), false, true, '')))[1]::text as n from pg_class c join pg_namespace s on s.oid = c.relnamespace where relkind = 'r' and nspname = 'public') x"; }

pg_dump --format=custom --compress=6 --file="$FILE.part" "$DB"
dropdb --if-exists --force "$TRIAL"
createdb --template=template0 --encoding=UTF8 --locale=C.UTF-8 "$TRIAL"
pg_restore --exit-on-error --no-owner --dbname="$TRIAL" "$FILE.part"
FOUND="$(rows "$TRIAL")"
[ -n "$FOUND" ] && [ "$(tables "$TRIAL")" = "$(tables "$DB")" ] || { echo "the restored copy is not complete" >&2; exit 1; }
mv "$FILE.part" "$FILE"
echo "backup $(basename "$FILE"), $(stat -c %s "$FILE") bytes; restored on trial: $FOUND"

# Old copies go only after a new one has proved itself.
find "$FOLDER" -maxdepth 1 -name "$DB-*.dump" -mtime "+$KEEP" -delete
