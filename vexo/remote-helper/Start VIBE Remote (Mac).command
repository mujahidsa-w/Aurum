#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "  VIBE Remote needs Node.js. Install the LTS version from https://nodejs.org"
  echo "  then open this file again."
  open https://nodejs.org
  read -n 1 -s -r -p "  Press any key to close."
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "  First run: installing VIBE Remote. This takes a minute..."
  npm install --omit=dev --no-audit --no-fund || exit 1
fi
echo "  The first time, macOS asks to allow Terminal under"
echo "  System Settings > Privacy & Security > Accessibility. Allow it, then open this file again."
node helper.mjs "$@"
