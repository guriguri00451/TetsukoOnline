---
type: Design
title: 顔の UV 展開
description: カメラ映像上の顔の三角形を、UV 空間の決まった位置に貼り直して送信用テクスチャを作る処理。
tags: [face, webgl, mediapipe]
sources:
  - resource: docs/TECH.md
    id: tech3
    title: TECH 3 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

方式の選定理由は [送信側で展開](/decisions/sender-side-uv-unwrap.md)。

# 使うデータ

MediaPipe の `canonical_face_model.obj`（468 頂点・UV・三角形）をビルド前に JSON 化して同梱する（[T-002](/milestones/m0/t-002.md)）。**Face Landmarker 出力の i 番目と obj の頂点 i 番目が対応する**ので、どの三角形をカメラ映像のどこから取るかが決まる。出力は 478 点だが 468〜477 は虹彩でメッシュに含まれないので捨てる。

# 描画

512×512 の専用 canvas（Three.js とは別の素の WebGL）に描く。

- 頂点位置 ＝ その頂点の UV（`uv * 2.0 - 1.0`）
- テクスチャ座標 ＝ その頂点のランドマーク座標（正規化・y 反転）
- フラグメント ＝ カメラ映像をサンプル

ランドマークは毎フレーム `bufferSubData` で更新し、インデックスと UV は固定。

# 注意点（WHY 付き）

- 推論は `requestVideoFrameCallback` で回し、同じカメラフレームを推論と描画の両方に使う。ずれを防ぐため
- 自分のプレビューの鏡像は表示側の話で、送るテクスチャは反転しない
- obj の UV は v が上向き。Three.js 側の `flipY` と合わせる。M0 で最初に確認する項目
- 横を向きすぎ（|yaw|>40° または |pitch|>30°、仮）や顔ロスト時は展開の描画をスキップする。canvas が前回の絵を保持するので、`captureStream` から前回フレームが送られ続ける。顔ロスト時は `face:lost` を送る

# 送信

`canvas.captureStream(30)` を `addTrack`。`maxBitrate` は 1Mbps 前後（実測で調整）。`contentHint = "detail"`、カクつくなら `"motion"`。

実装タスク：[T-004](/milestones/m0/t-004.md)
