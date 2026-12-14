---
type: Design
title: 性能の見積もりと測り方
description: 30fps・遅延 300ms の目標に対する端末負荷の内訳、逃げ道、計測方法。
tags: [performance, measurement]
sources:
  - resource: docs/TECH.md
    id: tech10
    title: TECH 10 章
  - resource: docs/SPEC.md
    id: spec7
    title: SPEC 7 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

**目標**：Chrome 最新版で顔テクスチャ送信 30fps、P2P 遅延 300ms 以内。

端末の負荷は「推論 1 + UV 展開 1 + 3D 描画 1 + 映像エンコード・デコード各 1 + 録画時はエンコードもう 1」。録画中が最重。

- 逃げ道：推論だけ 15fps に落とし、展開は毎フレーム（前回のランドマークで）描く
- 計測：`RTCPeerConnection.getStats()` の `roundTripTime` と `jitterBufferDelay` をデバッグ用オーバーレイに出す
- 推測で最適化せず、先に測る（グローバルのパフォーマンス規約）

関連：[UV 展開](/tech/uv-unwrap.md) · [収録](/spec/recording.md)
