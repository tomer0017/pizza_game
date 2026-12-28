#!/usr/bin/env bash
# systemd restarts a server that has stopped. This finds one that is still running but no longer answers.
#   health.sh <port> <service>
set -uo pipefail
for _ in 1 2 3 4; do
  curl -fsS -m 8 -o /dev/null "http://127.0.0.1:$1/api/health" 2>/dev/null && exit 0
  sleep 5
done
# Switched off by somebody on purpose: leave it off.
systemctl is-active --quiet "$2" || exit 0
echo "$2 does not answer; restarting it"
systemctl restart "$2"
