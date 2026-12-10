#!/usr/bin/env bash
# Replaces the minimal Fluxbox desktop with XFCE on display :1.
for i in $(seq 1 60); do pgrep -x fluxbox >/dev/null && break; sleep 1; done
pgrep -x xfce4-session >/dev/null && exit 0
pkill -x fluxbox || true
sleep 1
DISPLAY=:1 nohup dbus-launch --exit-with-session startxfce4 >/tmp/xfce.log 2>&1 &
