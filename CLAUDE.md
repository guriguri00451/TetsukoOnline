# 徹子の部屋オンライン

npm workspaces のモノレポ（`web` = Vite + TypeScript + Three.js、`shared` = 通信メッセージ型。`worker/` は M1 で追加）。

## コマンド（ルートで実行）

- セットアップ：`npm ci`
- 開発サーバ：`npm run dev`（Worker は別ターミナルで `npm run dev:worker`）
- テスト：`npm test`（vitest。一部だけなら `npm test -- <名前>`）
- lint：`npm run lint`（ESLint + Prettier チェック。整形は `npm run format`）
- 型チェック：`npm run typecheck`
- ビルド：`npm run build`

コミット前に `npm run lint && npm run typecheck && npm test` を通す。

## ドキュメント

- `docs/SPEC.md`：仕様（何を作るか）
- `docs/TECH.md`：技術設計（どう作るか）
- `docs/architecture/`：アーキテクチャ図
- `docs/ASSETS.md`：素材（BGM・3D モデル・声・画像・フォント）の出典とライセンスの台帳。素材を追加・差し替えたら同じ PR で更新する
- `PLAN.md`：マイルストーンとタスク
