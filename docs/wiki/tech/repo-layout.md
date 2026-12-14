---
type: Design
title: リポジトリ構成
description: npm workspaces のモノレポ構成と、各ディレクトリの責務。
tags: [repo, structure]
sources:
  - resource: docs/TECH.md
    id: tech1
    title: TECH 1 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

クライアントとサーバで通信メッセージの型を共有したいので、npm workspaces のモノレポにする。

```
web/        フロント（Vite + TypeScript + Three.js）
  src/
    face/       顔トラッキング・UV 展開（M0）
    studio/     3D シーン・アバター・カメラワーク
    net/        シグナリング・WebRTC・DataChannel
    show/       番組進行（タイマー・コーナー・お題・カンペ）
    record/     録画・音声ミックス
    ui/         画面（トップ / 待機 / 本編 / 保存）
  public/
    models/     glTF（スタジオ・アバター）
    audio/      BGM・ジングル
    media.json  BGM などのファイル指定
    topics.json お題リスト
worker/     マッチング / シグナリング（M1 で追加）
shared/     protocol.ts（WebSocket と DataChannel のメッセージ型）
```

- `media.json` は「BGM のファイルをコードに直接書かない」ための実体（[カンペと BGM](/spec/cue-card-intro.md)）。
- フロントの静的ファイルも Worker の static assets で配信し、デプロイ先を 1 つにまとめる（[デプロイ](/tech/deployment.md)）。
- コマンドは `CLAUDE.md` を参照。
