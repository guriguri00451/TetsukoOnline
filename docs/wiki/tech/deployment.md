---
type: Infrastructure
title: インフラとデプロイ
description: Cloudflare のリソース構成、ローカル開発、CI/CD、規模と費用の見積もり、ログ方針。
tags: [cloudflare, ci, deploy]
sources:
  - resource: docs/TECH.md
    id: tech9
    title: TECH 9 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

構成図は [構成図](/tech/architecture-diagrams.md)。サーバが持つのはマッチングと SDP 中継だけ（[方針](/decisions/server-stores-nothing.md)）。

# Cloudflare

すべて `wrangler.jsonc` 1 ファイルで管理。手作業は TURN キーの発行だけ。

| リソース | 設定 |
|---|---|
| Worker `tetsuko-online` | `/ws` を DO へ、それ以外は static assets |
| Durable Object `Lobby` | `migrations` で **`new_sqlite_classes`**。無料プランで使えるのは SQLite 版のみなので、ストレージは使わなくても登録はこちらに合わせる |
| Static assets | `web/dist` |
| Secrets | `TURN_KEY_ID`、`TURN_KEY_API_TOKEN`（本番は `wrangler secret put`、ローカルは `.dev.vars` で `.gitignore` 済み） |

ドメインは `*.workers.dev` のまま。独自ドメインは M4。環境は「ローカル」と「本番」の 2 つだけ（プレビューは `wrangler versions upload`）。

# ローカル開発

- `wrangler dev` と `vite` を同時に起動し、vite の proxy で `/ws` を流す。同じ PC の Chrome 2 タブで M1 を確認
- スマホ実機：`getUserMedia` は HTTPS 必須なので `cloudflared tunnel`
- TURN の確認は回線を分ける（[WebRTC](/tech/webrtc.md)）

# CI/CD（GitHub Actions）

| トリガー | 内容 |
|---|---|
| PR | `npm run lint`、`npm test`、`npm run build` |
| main への push | 上記 + `cloudflare/wrangler-action` で `wrangler deploy` |

GitHub Secrets は `CLOUDFLARE_API_TOKEN`（Workers の編集権限のみ）と `CLOUDFLARE_ACCOUNT_ID`。TURN のトークンは置かない。

# 規模・費用

ハッカソン〜小規模公開なら無料枠に収まる見込み（数字は公開前に料金ページで確認し直す）。

- **Lobby DO が 1 つなのがボトルネック**：1 スレッドで毎秒 1,000 リクエスト程度が目安。同時待機が数百人までは問題なく、超えたら役割別・地域別に分ける
- DO は最初にアクセスした人の近くに作られる。遠い人はシグナリングだけ遅いが、通話は P2P なので影響しない
- TURN を通るのは一般に 1〜2 割。1 組 5 分・1Mbps で片方向 40MB 前後

# ログ

Workers Logs（`wrangler tail`）。出すのは接続数・マッチ数・エラーだけで、プロフィールと IP は出さない。クライアント側のエラー収集はしない。
