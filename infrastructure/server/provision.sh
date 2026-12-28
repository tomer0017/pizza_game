#!/usr/bin/env bash
# Runs on the server as root. infrastructure/provision.sh sends this folder there and starts it.
set -euo pipefail
FILES="$(cd "$(dirname "$0")" && pwd)"
cd /
DOMAIN="$1" APP="$2" PORT="$3" KEY="$4"
[[ "$DOMAIN" =~ ^[a-z0-9.-]+$ && "$APP" =~ ^[a-z][a-z0-9]{2,30}$ && "$PORT" =~ ^[0-9]{4,5}$ && "$KEY" =~ ^ssh-[a-z0-9-]+\ [A-Za-z0-9+/=]+$ ]] || { echo "wrong arguments" >&2; exit 1; }
SITE="/home/$APP/htdocs/$DOMAIN"
CONF="/etc/nginx/sites-enabled/$DOMAIN.conf"
PANEL=/home/clp/htdocs/app/data/db.sq3
BACKUP="/root/backups/$APP-$(date -u +%Y%m%dT%H%M%SZ)"
log() { printf '  %s\n' "$*"; }
stop() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }
panel() { runuser -u clp -- sqlite3 "$PANEL" "$1"; }

# ---------------------------------------------------------------- everything that is not ours
# Every other site: its answer and its certificate. Every other service: when it was started. All of it has to be the
# same when this ends.
neighbours() {
  { grep -hoE '^\s*server_name [^;]+' /etc/nginx/sites-enabled/*.conf || true; } | awk '{for (i = 2; i <= NF; i++) print $i}' | grep -E '^[a-z0-9.-]+$' | grep -vxF "$DOMAIN" | sort -u | while read -r host; do
    status="$(curl -sk -o /dev/null -m 20 --resolve "$host:443:127.0.0.1" -w '%{http_code}' "https://$host/" || true)"
    print="$(openssl s_client -connect 127.0.0.1:443 -servername "$host" </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256 2>/dev/null | cut -d= -f2 || true)"
    echo "site $host $status $print"
  done
  systemctl list-units --type=service --state=running --no-legend --plain | awk '{print $1}' | grep -vE "^($APP|$APP-backup|$APP-health|postgresql(@.*)?|user@.*|session-.*|apt-.*|packagekit|fwupd|motd-news)\.service$" | sort | while read -r unit; do
    echo "service $unit $(systemctl show -p MainPID,ActiveEnterTimestampMonotonic --value "$unit" | tr '\n' ' ')"
  done
}
BEFORE="$(neighbours)"
log "not ours, compared at the end: $(grep -c '^site' <<<"$BEFORE") sites, $(grep -c '^service' <<<"$BEFORE") services"

KNOWN="$(panel "select count(*) from site where domain_name = '$DOMAIN';")"
if [ "$KNOWN" = 0 ]; then
  ! id "$APP" >/dev/null 2>&1 || stop "there is already a user $APP that does not belong to this site"
  ! ss -ltnH "sport = :$PORT" | grep -q . || stop "port $PORT is taken"
  ! systemctl cat "$APP.service" >/dev/null 2>&1 || stop "there is already a service $APP"
else
  [ "$(panel "select user from site where domain_name = '$DOMAIN';")" = "$APP" ] || stop "the site belongs to another user"
fi

install -d -m 700 "$BACKUP"
cp -a /etc/nginx/sites-enabled "$BACKUP/sites-enabled"
# As the panel's own user: files made by root beside its database would lock the panel out.
runuser -u clp -- sqlite3 -readonly "$PANEL" .dump | gzip > "$BACKUP/panel.sql.gz"
log "backup of the web server and the panel: $BACKUP"

# ---------------------------------------------------------------- the database
if ! [ -x /usr/bin/pg_lsclusters ]; then
  # Refreshes the list of what is available; nothing is installed or upgraded by it.
  apt-get update -q > "$BACKUP/apt-update.txt" 2>&1 || { tail -5 "$BACKUP/apt-update.txt" >&2; stop "the package list could not be refreshed"; }
  PLAN="$(apt-get -s install --no-install-recommends postgresql | grep -E '^[0-9]+ upgraded')"
  [[ "$PLAN" =~ ^0\ upgraded,\ [0-9]+\ newly\ installed,\ 0\ to\ remove ]] || stop "installing PostgreSQL would change other packages: $PLAN"
  # No other service is restarted because of the new packages.
  LC_ALL=C.UTF-8 NEEDRESTART_SUSPEND=1 DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends postgresql > "$BACKUP/apt.txt" 2>&1 || { tail -20 "$BACKUP/apt.txt" >&2; stop "PostgreSQL could not be installed"; }
  log "installed PostgreSQL: $PLAN"
fi
ss -ltnH 'sport = :5432' | awk '{print $4}' | grep -vE '^(127\.0\.0\.1|\[::1\]):' && stop "PostgreSQL listens to the outside" || true
sql() { runuser -u postgres -- psql -X -qAt -v ON_ERROR_STOP=1 -c "$1"; }

# ---------------------------------------------------------------- the site and its user
if [ "$KNOWN" = 0 ]; then
  # The password is thrown away: the site's user signs in with a key only.
  clpctl site:add:nodejs --domainName="$DOMAIN" --nodejsVersion=24 --appPort="$PORT" --siteUser="$APP" --siteUserPassword="$(openssl rand -base64 30 | tr -d '/+=')" </dev/null
  log "site created"
fi
install -d -m 700 -o "$APP" -g "$APP" "/home/$APP/.ssh"
KEYS="/home/$APP/.ssh/authorized_keys"
touch "$KEYS"; chown "$APP:$APP" "$KEYS"; chmod 600 "$KEYS"
grep -qF "$KEY" "$KEYS" || echo "$KEY" >> "$KEYS"
runuser -u "$APP" -- mkdir -p "$SITE/releases"
NODE="$(ls -d "/home/$APP/.nvm/versions/node/v24."*/bin/node 2>/dev/null | sort -V | tail -1 || true)"
[ -x "$NODE" ] || stop "Node 24 is missing for the user $APP"
log "Node: $("$NODE" --version)"

# The user of the site is the user of the database: the server knows who asks, so there is no password to lose.
[ "$(sql "select 1 from pg_roles where rolname = '$APP'")" = 1 ] || sql "create role \"$APP\" login connection limit 40"
if [ "$(sql "select 1 from pg_database where datname = '$APP'")" != 1 ]; then
  runuser -u postgres -- createdb --owner="$APP" --encoding=UTF8 --locale=C.UTF-8 --template=template0 "$APP"
  sql "revoke connect, temporary on database \"$APP\" from public"
  log "database created"
fi
runuser -u "$APP" -- psql -X -qAt -d "$APP" -c 'select 1' >/dev/null || stop "$APP cannot use its database"

# ---------------------------------------------------------------- the service
install -d -m 750 -o root -g "$APP" "/etc/$APP"
if [ ! -f "/etc/$APP/server.env" ]; then
  cat > "/etc/$APP/server.env" <<ENV
# Settings of the Dough District server. After a change: systemctl restart $APP
NODE_ENV=production
HOST=127.0.0.1
PORT=$PORT
PUBLIC_URL=https://$DOMAIN
DATABASE_URL=postgresql://$APP@localhost/$APP?host=/var/run/postgresql
TRUSTED_PROXIES=1
CLIENT_DIR=client
LOG_LEVEL=info

# Sign in with Google: fill in both to show the button.
# Google Cloud console > Credentials > OAuth client ID > Web application, with this redirect address:
#   https://$DOMAIN/api/auth/google/callback
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Sign in with a link by email: fill in both to show it. Example: smtps://user:password@smtp.example.com:465
SMTP_URL=
MAIL_FROM=
ENV
  log "settings written: /etc/$APP/server.env"
fi
chown "root:$APP" "/etc/$APP/server.env"; chmod 640 "/etc/$APP/server.env"

fill() { sed -e "s#@APP@#$APP#g" -e "s#@DOMAIN@#$DOMAIN#g" -e "s#@SITE@#$SITE#g" -e "s#@PORT@#$PORT#g" -e "s#@NODE@#$NODE#g" "$FILES/$1"; }
fill app.service > "/etc/systemd/system/$APP.service"
fill backup.service > "/etc/systemd/system/$APP-backup.service"
fill backup.timer > "/etc/systemd/system/$APP-backup.timer"
fill health.service > "/etc/systemd/system/$APP-health.service"
fill health.timer > "/etc/systemd/system/$APP-health.timer"
install -d -m 755 "/usr/local/lib/$APP"
install -m 755 "$FILES/backup.sh" "$FILES/health.sh" "/usr/local/lib/$APP/"
install -d -m 700 -o postgres -g postgres "/var/backups/$APP"
systemd-analyze verify "/etc/systemd/system/$APP"-{backup,health}.{service,timer} 2>&1 | grep -F "$APP" >&2 && stop "a unit file is wrong" || true
systemctl daemon-reload
systemctl enable --quiet "$APP.service"
systemctl enable --quiet --now "$APP-backup.timer" "$APP-health.timer"
log "service, health check and nightly backup are set up"

# ---------------------------------------------------------------- the web server
TEMPLATE="$(fill nginx.conf)"
# The panel's own copy comes first: it writes the configuration again whenever it renews the certificate.
FILE="$(mktemp)"; printf '%s\n' "$TEMPLATE" > "$FILE"; chmod 644 "$FILE"
panel "update site set vhost_template = cast(readfile('$FILE') as text) where domain_name = '$DOMAIN';"
rm -f "$FILE"
render() {
  sed -e "s#{{ssl_certificate_key}}#ssl_certificate_key /etc/nginx/ssl-certificates/$DOMAIN.key;#" -e "s#{{ssl_certificate}}#ssl_certificate /etc/nginx/ssl-certificates/$DOMAIN.crt;#" \
      -e "s#{{nginx_access_log}}#access_log /home/$APP/logs/nginx/access.log main;#" -e "s#{{nginx_error_log}}#error_log /home/$APP/logs/nginx/error.log;#" -e "s#{{settings}}##" <<<"$TEMPLATE"
}
apply() {
  render > "$CONF"
  if ! nginx -t 2>"$BACKUP/nginx-test.txt"; then
    cat "$BACKUP/nginx-test.txt" >&2
    if [ -f "$BACKUP/sites-enabled/$DOMAIN.conf" ]; then cp -a "$BACKUP/sites-enabled/$DOMAIN.conf" "$CONF"; else rm -f "$CONF"; fi
    nginx -t && systemctl reload nginx
    stop "the web server refused the configuration; the previous one is back"
  fi
  systemctl reload nginx
}
[ -f "$CONF" ] && [ "$(render)" = "$(cat "$CONF")" ] || apply
log "web server configured"

CERT="/etc/nginx/ssl-certificates/$DOMAIN.crt"
if ! openssl x509 -in "$CERT" -noout -issuer 2>/dev/null | grep -qi "let's encrypt" || ! openssl x509 -in "$CERT" -noout -checkend 2592000 >/dev/null; then
  clpctl lets-encrypt:install:certificate --domainName="$DOMAIN" </dev/null
  # The panel may have written its own version of the file.
  [ "$(render)" = "$(cat "$CONF")" ] || apply
fi
log "certificate: $(openssl x509 -in "$CERT" -noout -issuer -enddate | tr '\n' ' ')"

AFTER="$(neighbours)"
if [ "$BEFORE" = "$AFTER" ]; then log "every other site and service is exactly as before"; else echo "SOMETHING ELSE CHANGED:" >&2; diff <(echo "$BEFORE") <(echo "$AFTER") >&2; exit 1; fi
