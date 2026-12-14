---
type: Design
title: 頭部姿勢
description: 変換行列から回転・平行移動を取り出し、首と頭のボーンに分配して補間する方法。
tags: [face, pose, three]
sources:
  - resource: docs/TECH.md
    id: tech4
    title: TECH 4 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

- `facialTransformationMatrixes[0]` から回転（クォータニオン）と平行移動を取る。MediaPipe の座標系（cm・右手系）から Three.js への変換は**1 か所の関数にだけ置く**
- アバターは座っているので、回転は**首:頭 = 3:7 程度で分配**し、平行移動は小さくクランプして頭の揺れ程度にだけ使う
- 受信側は届いた最新値に向けて slerp で補間する（30Hz の階段状の動きを消すため）
- 映像は jitter buffer の分だけ DataChannel より遅れる。顔と首の向きがずれて見えたら、受信側で姿勢を固定時間（例：100ms）遅らせる。設定値として持ち、M1 で調整する

メッセージは [`pose`](/tech/datachannel-messages.md)。ボーン名は [ノード名の約束](/tech/avatar-node-contract.md)。実装タスク：[T-003](/milestones/m0/t-003.md)
