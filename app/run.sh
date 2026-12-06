#!/bin/sh
# (re)start the control plane + assistant + UI (port 8880) and its AP2 sidecar (127.0.0.1:8881)
cd "$(dirname "$0")"; [ -f data/server.pid ] && { P=$(cat data/server.pid); kill $P 2>/dev/null; for i in 1 2 3 4 5 6 7 8 9 10; do kill -0 $P 2>/dev/null || break; sleep 0.5; done; }; pkill -f "$(pwd)/[a]p2-sidecar/server.py" 2>/dev/null; sleep 1   # pkill: only this checkout's sidecar
[ -f .env ] && set -a && . ./.env && set +a
# shared demo secrets (outside both repos): Zoommer demo-admin token + SMS gateway key, created on first run
S=../.demo-secrets.env; [ -f "$S" ] || { umask 077; printf 'DEMO_ADMIN_TOKEN=%s\nSMS_GATEWAY_KEY=%s\n' "$(openssl rand -hex 16)" "$(openssl rand -hex 16)" > "$S"; }
set -a; . "$S"; set +a
chmod 700 data 2>/dev/null; umask 077   # server.log carries the UI link (token): owner only
rm -f data/server.log; HOST=${HOST:-100.80.255.1} PORT=${PORT:-8880} setsid nohup node src/server.js > data/server.log 2>&1 < /dev/null & echo $! > data/server.pid; sleep 3; head -3 data/server.log
