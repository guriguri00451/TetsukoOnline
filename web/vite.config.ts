import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// マルチページ: 本体 index.html に加えて確認用ページもビルド出力に含める
// /ws は wrangler dev（Worker + DO）へ流す。WebSocket なので ws: true が必須
// 録画スクリプト（scripts/record-demo.mjs）は別ポートで専用の Worker を立てるので、環境変数で差し替えられるようにする
const WRANGLER_DEV_ORIGIN = process.env.TETSUKO_WORKER_ORIGIN ?? 'http://localhost:8787';

export default defineConfig({
  server: {
    // scripts/start-tunnel.sh の cloudflared quick tunnel 経由のアクセスを通す（未許可ホストは Vite が 403 にする）
    allowedHosts: ['.trycloudflare.com'],
    proxy: { '/ws': { target: WRANGLER_DEV_ORIGIN, ws: true } },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        debugUnwrap: resolve(import.meta.dirname, 'debug-unwrap.html'),
        debugCameras: resolve(import.meta.dirname, 'debug-cameras.html'),
      },
    },
  },
});
