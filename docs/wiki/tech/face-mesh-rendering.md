---
type: Design
title: 顔メッシュの描画
description: Three.js で顔メッシュに映像を貼るときのマテリアルとテクスチャの決め事。
tags: [three, rendering]
sources:
  - resource: docs/TECH.md
    id: tech82
    title: TECH 8.2 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

- canonical face model のジオメトリに、相手の `<video>` から作った `VideoTexture` を貼る。`colorSpace = SRGBColorSpace`
- マテリアルは `MeshBasicMaterial`（ライティングなし）。映像にはすでに本人側の照明が乗っているので、スタジオのライトを重ねると不自然に暗くなる
- 自分のアバターには、送信用の 512×512 canvas を `CanvasTexture` で直接貼る（遅延なし）
- 口まわりの変形と口の中の黒は [口まわりの表情](/tech/mouth-expression.md)

首・頭への反映は [頭部姿勢](/tech/head-pose.md)、顔メッシュを付ける位置は [ノード名の約束](/tech/avatar-node-contract.md)。
