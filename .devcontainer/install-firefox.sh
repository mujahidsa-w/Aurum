#!/usr/bin/env bash
# Installs Firefox from Mozilla (Ubuntu's apt package is a snap stub that does not work in containers).
set -e
if command -v firefox >/dev/null && [ -x /opt/firefox/firefox ]; then exit 0; fi
sudo apt-get update
sudo apt-get install -y --no-install-recommends xz-utils bzip2 libgtk-3-0 libdbus-glib-1-2 libx11-xcb1 libpci3
sudo apt-get install -y --no-install-recommends libasound2t64 || sudo apt-get install -y --no-install-recommends libasound2
wget -qO /tmp/firefox.tar "https://download.mozilla.org/?product=firefox-latest&os=linux64&lang=en-US"
sudo tar -xf /tmp/firefox.tar -C /opt
sudo ln -sf /opt/firefox/firefox /usr/local/bin/firefox
rm -f /tmp/firefox.tar
