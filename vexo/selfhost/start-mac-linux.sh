#!/bin/sh
# VIBE server on macOS or Linux. One-time setup (see README.txt):
#   cloudflared tunnel login && cloudflared tunnel create vibe && cloudflared tunnel route dns vibe vibe.example.com
# then put the matching config.yml in this folder. This runs the server and the tunnel.
cd "$(dirname "$0")"
mkdir -p logs
node server.mjs >> logs/server.log 2>&1 &
S=$!
trap 'kill $S 2>/dev/null' EXIT INT TERM
cloudflared tunnel --no-autoupdate --config config.yml run
