---
type: Diagram
title: 構成図
description: システム全体・クライアント内部のデータの流れ・マッチングのシーケンスの 3 つの図への入口。
tags: [architecture, mermaid]
sources:
  - resource: docs/architecture/architecture.md
    id: arch
    title: 技術構成図
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

図そのものは重複を避けるため複製せず、[architecture.md](../../architecture/architecture.md) に置いたまま。何が描いてあるかだけ書く。

1. **システム全体**：ブラウザ A/B、Cloudflare（Worker・Static Assets・Lobby DO・TURN）、外部（YouTube・GitHub Actions）。映像・音声・DataChannel は P2P で、TURN は直接つながらないときだけ使う → [WebRTC](/tech/webrtc.md)・[デプロイ](/tech/deployment.md)
2. **クライアント内部のデータの流れ**：送信（カメラ → FaceLandmarker → UV 展開 → 映像トラック）、受信（相手の映像・姿勢 → 顔メッシュ・頭ボーン）、録画（Web Audio ミックス + canvas → MediaRecorder）→ [UV 展開](/tech/uv-unwrap.md)・[音声ルーティング](/tech/audio-recording.md)
3. **マッチングから番組開始まで**：join → `matchPairs()` → TURN 認証情報発行 → matched → offer/answer/ICE 中継 → P2P 確立 → `profile` と `show:segment` → [Lobby](/tech/signaling-lobby.md)・[マッチング](/spec/matching.md)
