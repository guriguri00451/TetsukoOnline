---
type: Design
title: WebRTC
description: 接続の主導側、トラック構成、切断時の扱い。
tags: [webrtc, p2p]
sources:
  - resource: docs/TECH.md
    id: tech53
    title: TECH 5.3 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

- **司会側が offer を出す**。番組進行・カメラの決定権も司会にあるので、主導側を揃える
- 映像 1・音声 1・DataChannel 1。音声は `echoCancellation` / `noiseSuppression` を有効にする
- 接続が `failed` になったら番組を終了して待機に戻す（ICE restart はやらない）
- TURN は直接つながらなかった組だけが通る。確認は**回線を分けて**行う（片方をテザリングにする等）。同じ LAN では TURN なしでつながるので、飛ばすと「会場では動いたのに家同士だとつながらない」になる（[デプロイ](/tech/deployment.md)）

メッセージは [DataChannel](/tech/datachannel-messages.md)。
