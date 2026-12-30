#!/usr/bin/env bash
# Start Tabliya on the shop's computer.
#   ./infra/local.sh [--demo] [--design baladi|layali|saree3]
set -euo pipefail
cd "$(dirname "$0")/.."

SEED_DEMO=false
DESIGN=${DESIGN:-baladi}
while [ $# -gt 0 ]; do
  case "$1" in
    --demo) SEED_DEMO=true ;;
    --design) DESIGN=$2; shift ;;
    *) echo "Usage: $0 [--demo] [--design baladi|layali|saree3]" >&2; exit 1 ;;
  esac
  shift
done
case "$DESIGN" in baladi|layali|saree3) ;; *) echo "Unknown design: $DESIGN" >&2; exit 1 ;; esac

# The address other devices on the Wi-Fi use to reach this computer.
lan_ip() {
  if command -v ip >/dev/null 2>&1; then
    ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); exit }}'
  else
    ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true
  fi
}
IP=${LAN_IP:-$(lan_ip)}
if [ -z "$IP" ]; then
  # No default route (a router with no internet): take the first private address.
  IP=$(hostname -I 2>/dev/null | awk '{print $1}')
fi
[ -n "$IP" ] || { echo "Could not find the network address. Run again with LAN_IP=192.168.x.x" >&2; exit 1; }

export DESIGN SEED_DEMO DEMO_MODE=$SEED_DEMO PUBLIC_WEB_URL="http://$IP:3000"
docker compose up -d --build

echo "Waiting for the server..."
for _ in $(seq 1 90); do
  docker compose exec -T api node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null && break
  sleep 2
done

out=$(docker compose exec -T api node dist/src/cli/banner.js)
echo "$out"
if echo "$out" | grep -q 'restaurants: 0'; then
  if [ -t 0 ]; then
    echo "No restaurant yet. Create it now."
    read -rp "Short name in English letters (e.g. lamma): " slug
    read -rp "اسم المطعم بالعربي: " name_ar
    read -rp "Restaurant name in English: " name_en
    read -rp "Owner email: " email
    read -rsp "Owner password (8+ characters): " password; echo
    OWNER_PASSWORD=$password docker compose exec -T -e OWNER_PASSWORD api node dist/src/cli/create-restaurant.js "$slug" "$name_ar" "$name_en" "$email"
  else
    echo "No restaurant yet. Run this script in a terminal to create one, or add --demo."
  fi
fi
[ "$SEED_DEMO" = true ] && echo "Demo accounts: owner|manager|cashier|kitchen|waiter|driver @lamma.demo, password tabliya123"
echo "Stop with: docker compose down"
