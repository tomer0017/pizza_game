#!/usr/bin/env bash
# Plays on the live server with real browsers: two people in one room, a whole game to its end, coming back after closing
# the browser, five at one table, and a restart of the server in the middle of a game. Takes about four minutes.
#
#   infrastructure/check-live.sh [folder for pictures] [more for Playwright, such as -g "five sit"]
#
# The restart interrupts everybody who is playing for a few seconds; their games go on. To leave it out: NO_RESTART=1
source "$(dirname "$0")/common.sh"
[ -n "${NO_RESTART:-}" ] || export LIVE_RESTART="[\"ssh\",\"-o\",\"BatchMode=yes\",\"root@$SERVER\",\"systemctl restart $SITE_USER.service\"]"
export LIVE_URL="https://$DOMAIN" LIVE_PICTURES="${1:-}"
npx playwright test --config playwright.live.config.ts "${@:2}"
