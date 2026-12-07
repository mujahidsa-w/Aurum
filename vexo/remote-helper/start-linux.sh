#!/bin/bash
# Needs an X11 session (on Wayland, log in with "GNOME on Xorg" or similar).
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Install Node.js 18 or newer first (https://nodejs.org)."; exit 1; }
[ -d node_modules ] || npm install --omit=dev --no-audit --no-fund || exit 1
exec node helper.mjs "$@"
