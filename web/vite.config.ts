import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// マルチページ: 本体 index.html に加えて確認用ページもビルド出力に含める
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        debugUnwrap: resolve(import.meta.dirname, 'debug-unwrap.html'),
      },
    },
  },
});
