#!/usr/bin/env bash
# Worker（wrangler dev :8787）と Web（vite :5173）をまとめて起動する。Ctrl+C で両方止まる。
set -euo pipefail

cd "$(dirname "$0")/.."

# vite の /ws プロキシは :8787 固定。wrangler は使用中だと黙って別ポートに逃げるので、
# 別チェックアウトの dev サーバが残っていると、そっちの Worker に繋がってしまう
WORKER_PORT=8787
WEB_PORT=5173

assert_port_free() {
  local pid
  pid=$(lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | head -n1 || true)
  if [ -n "$pid" ]; then
    echo "[start] ポート $1 が使用中（PID $pid: $(ps -o command= -p "$pid" | cut -c1-100)）" >&2
    echo "[start] 先にそのプロセスを止めてから再実行してね" >&2
    exit 1
  fi
}

assert_port_free "$WORKER_PORT"
assert_port_free "$WEB_PORT"

if [ ! -d node_modules ]; then
  echo "[start] node_modules が無いので npm ci を実行"
  npm ci
fi

# wrangler.jsonc の assets.directory が ../web/dist を指しているため、未ビルドだと wrangler dev が失敗する
if [ ! -d web/dist ]; then
  echo "[start] web/dist が無いので先にビルド"
  npm run build
fi

# npm → wrangler → workerd と多段に子を持つので、親だけ kill するとポートを掴んだまま残る
kill_tree() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null || true); do
    kill_tree "$child"
  done
  kill "$1" 2>/dev/null || true
}

# macOS 標準の bash 3.2 は set -u 下で空配列展開がエラーになるので、配列でなく文字列で持つ
PIDS=""
cleanup() {
  local pid
  for pid in $PIDS; do
    kill_tree "$pid"
  done
}
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM

# 両方バックグラウンドにして wait する。前面で動かすと bash は子の終了まで trap を実行しない
npm run dev:worker &
PIDS="$PIDS $!"
npm run dev -w web -- --port "$WEB_PORT" --strictPort &
PIDS="$PIDS $!"

# どちらかが落ちたら、もう片方も止めて終わる（bash 3.2 には wait -n が無いのでポーリング）
while true; do
  for pid in $PIDS; do
    kill -0 "$pid" 2>/dev/null || exit 1
  done
  sleep 1 &
  wait $! || true
done
