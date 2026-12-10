#!/usr/bin/env bash
# Installs a full XFCE desktop (taskbar, start menu, file manager) for the Codespaces browser desktop.
set -e
if ! command -v startxfce4 >/dev/null; then
  sudo apt-get update
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    xfce4 xfce4-terminal xfce4-whiskermenu-plugin xfce4-taskmanager thunar mousepad ristretto \
    dbus-x11 adwaita-icon-theme fonts-noto-core fonts-noto-color-emoji
fi
