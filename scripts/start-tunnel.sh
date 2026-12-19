#!/usr/bin/env bash
# start.sh の HTTPS トンネル版。別端末（スマホなど）からデプロイ無しで試す用。
# getUserMedia は https でないと使えないため、LAN の IP 直打ちではなく cloudflared の quick tunnel を使う。
set -euo pipefail

cd "$(dirname "$0")/.."

WORKER_PORT=8787
WEB_PORT=5173
TUNNEL_WAIT_SECONDS=30

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "[tunnel] cloudflared が無いよ。brew install cloudflared で入れてね" >&2
  exit 1
fi

assert_port_free() {
  local pid
  pid=$(lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | head -n1 || true)
  if [ -n "$pid" ]; then
    echo "[tunnel] ポート $1 が使用中（PID ${pid}）。先に止めてから再実行してね" >&2
    exit 1
  fi
}
assert_port_free "$WORKER_PORT"
assert_port_free "$WEB_PORT"

[ -d node_modules ] || npm ci
[ -d web/dist ] || npm run build

kill_tree() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null || true); do
    kill_tree "$child"
  done
  kill "$1" 2>/dev/null || true
}

PIDS=""
TUNNEL_LOG=$(mktemp)
cleanup() {
  local pid
  for pid in $PIDS; do
    kill_tree "$pid"
  done
  rm -f "$TUNNEL_LOG"
}
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM

cloudflared tunnel --url "http://localhost:$WEB_PORT" >"$TUNNEL_LOG" 2>&1 &
PIDS="$PIDS $!"

# URL は起動ごとに変わる。Worker の Origin 許可に渡す必要があるので、Worker より先に取得する
TUNNEL_URL=""
for _ in $(seq "$TUNNEL_WAIT_SECONDS"); do
  TUNNEL_URL=$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -n1 || true)
  [ -n "$TUNNEL_URL" ] && break
  sleep 1
done
if [ -z "$TUNNEL_URL" ]; then
  echo "[tunnel] ${TUNNEL_WAIT_SECONDS}秒待ってもトンネル URL が取れなかった。ログ:" >&2
  cat "$TUNNEL_LOG" >&2
  exit 1
fi

# --var は wrangler.jsonc の vars を上書きするだけで、設定ファイルは触らない
npm run dev -w worker -- --var "ALLOWED_ORIGINS:http://localhost:$WEB_PORT,$TUNNEL_URL" &
PIDS="$PIDS $!"
npm run dev -w web -- --port "$WEB_PORT" --strictPort &
PIDS="$PIDS $!"

echo ""
echo "[tunnel] 別端末ではこの URL を開いてね → $TUNNEL_URL"
echo ""

while true; do
  for pid in $PIDS; do
    kill -0 "$pid" 2>/dev/null || exit 1
  done
  sleep 1 &
  wait $! || true
done
