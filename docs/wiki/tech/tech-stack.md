---
type: Design
title: 技術スタック
description: フロント・顔トラッキング・通信・サーバ・テストで使うライブラリと、その使い方の要点。
tags: [stack, libraries]
sources:
  - resource: docs/SPEC.md
    id: spec4
    title: SPEC 4 章
  - resource: docs/TECH.md
    id: tech2
    title: TECH 2 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

| 用途 | 技術 | メモ |
|---|---|---|
| フロント | TypeScript + Vite + Three.js（`GLTFLoader`） | 3D は各クライアントがローカル描画 |
| 顔トラッキング | `@mediapipe/tasks-vision` の `FaceLandmarker` | `delegate: "GPU"`、`runningMode: "VIDEO"`、`outputFacialTransformationMatrixes: true`、`outputFaceBlendshapes: true` |
| blendshape | `jawOpen`・`mouthPucker`・`mouthSmile` のみ | 他は使わない。理由は [口の形](/decisions/mouth-via-mesh-deformation.md) |
| 通信 | WebRTC（映像 1・音声 1・DataChannel 1） | [WebRTC](/tech/webrtc.md) |
| マッチング / シグナリング | Cloudflare Workers + Durable Objects | [Lobby](/tech/signaling-lobby.md) |
| TURN | Cloudflare TURN（または coturn） | 認証情報はマッチごとに短命で発行 |
| メッセージ検証 | `zod` | WebSocket で受けた内容は Worker 側で必ず検証 |
| テスト | `vitest` | マッチングは純粋関数に切り出してテスト |

MediaPipe の wasm とモデル（`face_landmarker.task`）の置き場所（CDN 固定 or `web/public/` 同梱）は [PLAN の承認事項](/milestones/roadmap.md) で扱っている。
