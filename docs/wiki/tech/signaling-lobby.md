---
type: Design
title: シグナリングと Lobby
description: 1 つの Durable Object がマッチングと SDP/ICE 中継を担う構成と、TURN 認証情報の扱い。
tags: [worker, durable-objects, signaling]
sources:
  - resource: docs/TECH.md
    id: tech51
    title: TECH 5.1 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

- 全員が 1 つの DO（`Lobby`）に WebSocket でつながる。相手のソケットも同じ DO にいるので、SDP / ICE は転送するだけ
- WebSocket はハイバネーションを使わない普通の `accept()`。ハイバネーションだとメモリ上の待機キューが消えうるため、復元処理（`serializeAttachment` から再構築）が要る。ハッカソンではそこまでやらない
- TURN の認証情報は、マッチ成立のたびに Worker が Cloudflare TURN の API で**短命のものを発行**し、`matched` に `iceServers` として載せる。API トークンは `wrangler secret`
- 受信メッセージは `zod` で必ず検証する
- マッチングのルール（[仕様](/spec/matching.md)）は `matchPairs(waiting, now) => Pair[]` として DO から切り離した**純粋関数**にし、vitest でテストする
- DO 1 つがボトルネックになる条件と対処は [デプロイ](/tech/deployment.md)

流れ：join → [マッチング](/spec/matching.md) → TURN 発行 → matched → offer / answer / ICE（[構成図](/tech/architecture-diagrams.md)の 3）
