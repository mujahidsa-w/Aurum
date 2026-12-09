#!/usr/bin/env bash
# Aurum online server: install or update on a Linux machine (Ubuntu or Debian;
# for example a free Oracle Cloud "Always Free" VM). Run as root:
#
#   curl -fsSL https://raw.githubusercontent.com/mujahidsa-w/Aurum/claude/confident-ptolemy-jjush8/Aurum/server/install.sh | sudo bash
#
# It downloads the latest server build from the repository's "aurum-latest"
# release, runs it as a service that starts with the machine and restarts if
# it stops, and opens the game port (UDP 24680) in the machine's firewall.
# The cloud's own firewall (Oracle: the subnet's Security List) must allow
# UDP 24680 too; see README.md.
#
# Run it again to update the server. Players and clans are kept in
# /var/lib/aurum. Optional: PORT=30000 before "bash" for another port.
set -euo pipefail

REPO="mujahidsa-w/Aurum"
PORT="${PORT:-24680}"
DIR=/opt/aurum
DATA=/var/lib/aurum

if [ "$(id -u)" -ne 0 ]; then
	echo "Run as root (sudo bash install.sh)." >&2
	exit 1
fi

case "$(uname -m)" in
	x86_64|amd64) ARCH=x86_64 ;;
	aarch64|arm64) ARCH=arm64 ;;
	*) echo "Unsupported processor: $(uname -m)" >&2; exit 1 ;;
esac

echo "== Downloading the Aurum server ($ARCH)"
command -v curl >/dev/null || (apt-get update -qq && apt-get install -y -qq curl)
mkdir -p "$DIR" "$DATA"
TMP=$(mktemp)
curl -fL --retry 3 -o "$TMP" "https://github.com/$REPO/releases/download/aurum-latest/aurum-server-linux-$ARCH.tar.gz"
tar -xzf "$TMP" -C "$DIR"
rm -f "$TMP"
chmod +x "$DIR/aurum-server"

id aurum >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin aurum
chown -R aurum:aurum "$DATA"

echo "== Installing the service"
cat > /etc/systemd/system/aurum.service <<EOF
[Unit]
Description=Aurum game server
After=network-online.target
Wants=network-online.target

[Service]
User=aurum
WorkingDirectory=$DATA
Environment=HOME=$DATA
ExecStart=$DIR/aurum-server --headless -- --server --port $PORT --accounts $DATA/server_accounts.json --clans $DATA/clans.json
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable aurum >/dev/null
systemctl restart aurum

echo "== Opening UDP $PORT in the firewall"
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
	ufw allow "$PORT/udp" >/dev/null
fi
if command -v iptables >/dev/null; then
	# Oracle's Ubuntu images reject everything but SSH by default.
	iptables -C INPUT -p udp --dport "$PORT" -j ACCEPT 2>/dev/null \
		|| iptables -I INPUT 1 -p udp --dport "$PORT" -j ACCEPT
	if command -v netfilter-persistent >/dev/null; then
		netfilter-persistent save >/dev/null 2>&1 || true
	elif [ -d /etc/iptables ]; then
		iptables-save > /etc/iptables/rules.v4
	fi
fi

sleep 3
if systemctl is-active --quiet aurum; then
	IP=$(curl -fs4 --max-time 5 https://api.ipify.org || hostname -I | awk '{print $1}')
	echo
	echo "Aurum server is running."
	echo "In the game: Play > Join a city > $IP$([ "$PORT" = 24680 ] || echo ":$PORT")"
	echo "Logs: journalctl -u aurum -f"
else
	echo "The server did not start. Logs:" >&2
	journalctl -u aurum -n 40 --no-pager >&2
	exit 1
fi
