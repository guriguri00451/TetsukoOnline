import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// マルチページ: 本体 index.html に加えて確認用ページもビルド出力に含める
// /ws は wrangler dev（Worker + DO）へ流す。WebSocket なので ws: true が必須
const WRANGLER_DEV_ORIGIN = 'http://localhost:8787';

export default defineConfig({
  server: {
    proxy: { '/ws': { target: WRANGLER_DEV_ORIGIN, ws: true } },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        debugUnwrap: resolve(import.meta.dirname, 'debug-unwrap.html'),
      },
    },
  },
});
