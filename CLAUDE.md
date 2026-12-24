# テチコの部屋オンライン

npm workspaces のモノレポ（`web` = Vite + TypeScript + Three.js、`shared` = 通信メッセージ型。`worker/` は M1 で追加）。

## コマンド（ルートで実行）

- セットアップ：`npm ci`
- 開発サーバ：`npm run dev`（Worker は別ターミナルで `npm run dev:worker`）
- テスト：`npm test`（vitest。一部だけなら `npm test -- <名前>`）
- lint：`npm run lint`（ESLint + Prettier チェック。整形は `npm run format`）
- 型チェック：`npm run typecheck`
- ビルド：`npm run build`
- 動作確認の動画：`npm run record:demo -- --face <顔の動画> --seconds 20`（詳しくは `docs/recording-demo.md`）

コミット前に `npm run lint && npm run typecheck && npm test` を通す。

## Issue を実装するときの流れ

PR を出すのは人の責任なので、人が確認してから PR を作る。

1. 作業ブランチでコミットしたら、確認なしで push してよい（main には push しない）
2. 画面や番組の動きが変わる変更なら、動作確認の動画を撮る。録画できただけで終わりにせず、ffmpeg で静止画を切り出して、期待どおりに映っているかを自分で確かめる。録画は `npm run record:demo`。動画に映らないもの（音・実機でしか分からないこと）は、実機で確認する項目（画面・操作・期待する結果）を書いて渡す
3. 変更内容・テスト結果・動画（または確認項目）を見せて止まる。PR は「PR出して」と言われてから作る
4. PR を作ったら、動画を `gh pr comment <番号> --attach <動画>` で添付する（10MB まで。超えたら本文に「ローカルで確認済み」と書く）

## ブランチ

- 長命ブランチは `main` と `publish` の 2 本。`main` は ruleset で直 push 禁止（PR 必須・CI の `check` 通過必須・merge commit のみ）。main へのマージでは本番は変わらない
- 本番に出すのは `publish` への push だけ（CI の deploy が走る）。手順は `git push origin main:publish`。`publish` は ruleset で削除・force push 禁止、`check` 通過済みのコミットしか push できない。`publish` で直接コミットはしない
- 作業ブランチは `<種類>/<内容>`：`feature/` `fix/` `docs/` `chore/` `refactor/` など。例：`fix/remove-skip-button`
- Orca のワーカーが作るブランチには `guriguri00451/` が自動で前に付く（例：`guriguri00451/feature/spectator`）。この接頭辞はそのままでよい
- 複数ワーカーの成果をまとめる統合ブランチは `orch/<内容>`。ここから main へ PR を出す
- マージ後のブランチは GitHub が自動で消す。ローカルは `git fetch --prune` のあと `git branch --merged origin/main` で残骸を消す

## ドキュメント

- `docs/SPEC.md`：仕様（何を作るか）
- `docs/TECH.md`：技術設計（どう作るか）
- `docs/architecture/`：アーキテクチャ図
- `docs/ASSETS.md`：素材（BGM・3D モデル・声・画像・フォント）の出典とライセンスの台帳。素材を追加・差し替えたら同じ PR で更新する
- `PLAN.md`：マイルストーンとタスク
