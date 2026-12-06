#!/bin/sh
# (Re)start the Zoommer mock detached on 100.80.255.1:$PORT (default 4300). Log and pid are per port
# (data/server-$PORT.log / .pid), so a second instance on another port never stops this one.
cd "$(dirname "$0")"; mkdir -p data; PORT=${PORT:-4300}
[ -f data/server-$PORT.pid ] && kill $(cat data/server-$PORT.pid) 2>/dev/null; sleep 1
[ -f .env ] && set -a && . ./.env && set +a
# shared demo secrets (outside both repos): Zoommer demo-admin token + SMS gateway key, created on first run
S=../.demo-secrets.env; [ -f "$S" ] || { umask 077; printf 'DEMO_ADMIN_TOKEN=%s\nSMS_GATEWAY_KEY=%s\n' "$(openssl rand -hex 16)" "$(openssl rand -hex 16)" > "$S"; }
set -a; . "$S"; set +a
HOST=${HOST:-100.80.255.1} PORT=$PORT setsid nohup node --import tsx src/server.ts > data/server-$PORT.log 2>&1 < /dev/null & echo $! > data/server-$PORT.pid; sleep 3; cat data/server-$PORT.log
