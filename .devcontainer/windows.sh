#!/usr/bin/env bash
# Runs Windows inside this Codespace as a virtual machine (https://github.com/dockur/windows).
# Usage: bash .devcontainer/windows.sh [11|10]   (default 11)
# Open it from the PORTS tab: port 8006.
set -e
VERSION="${1:-11}"

echo "== 1/4 Checking KVM (hardware virtualization) =="
if [ ! -e /dev/kvm ]; then
  echo
  echo "XX  /dev/kvm is not available on this Codespace."
  echo "XX  Windows cannot run at a usable speed without it. Stopping here."
  echo "XX  (لا يوجد KVM في هذا الجهاز، لذلك لا يمكن تشغيل ويندوز)"
  exit 1
fi
sudo chmod 666 /dev/kvm || true
echo "OK  KVM found."

echo "== 2/4 Checking Docker =="
if ! command -v docker >/dev/null || ! docker info >/dev/null 2>&1; then
  echo
  echo "XX  Docker is not running yet. Rebuild the codespace first:"
  echo "XX  Ctrl+Shift+P -> 'Codespaces: Rebuild Container', then run this script again."
  exit 1
fi
echo "OK  Docker is running."

echo "== 3/4 Choosing resources =="
CORES=$(nproc)
MEM_GB=$(free -g | awk '/^Mem:/{print $2}')
RAM=$(( MEM_GB > 6 ? MEM_GB - 2 : 4 ))
# Store the VM on whichever disk has the most free space.
BEST=""; BEST_FREE=0
for d in /tmp /workspaces "$HOME"; do
  [ -d "$d" ] || continue
  f=$(df -BG --output=avail "$d" | tail -1 | tr -dc '0-9')
  if [ "$f" -gt "$BEST_FREE" ]; then BEST="$d"; BEST_FREE="$f"; fi
done
STORAGE="$BEST/windows-storage"
DISK=$(( BEST_FREE - 4 )); [ "$DISK" -gt 64 ] && DISK=64
echo "OK  Windows $VERSION | ${CORES} cores | ${RAM}G RAM | disk ${DISK}G at $STORAGE (${BEST_FREE}G free)"
if [ "$DISK" -lt 24 ]; then
  echo "XX  Not enough free disk space (need about 28G free). Pick a bigger machine type."
  exit 1
fi
mkdir -p "$STORAGE"

echo "== 4/4 Starting Windows =="
docker rm -f windows >/dev/null 2>&1 || true
docker run -d --name windows \
  -e VERSION="$VERSION" -e CPU_CORES="$CORES" -e RAM_SIZE="${RAM}G" -e DISK_SIZE="${DISK}G" \
  -p 8006:8006 --device=/dev/kvm --device=/dev/net/tun --cap-add NET_ADMIN \
  -v "$STORAGE:/storage" --stop-timeout 120 \
  dockurr/windows
echo
echo "OK  Started. Open the PORTS tab -> port 8006 -> globe icon."
echo "    First run downloads and installs Windows automatically (about 15-40 minutes)."
echo "    Progress: docker logs -f windows"
