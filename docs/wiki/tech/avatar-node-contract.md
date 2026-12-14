---
type: Protocol
title: アバターのノード名の約束
description: Blender で作るモデルとコードの間の取り決め。この名前を守れば仮モデルから本番モデルへファイル差し替えだけで移行できる。
tags: [avatar, gltf, blender]
sources:
  - resource: docs/TECH.md
    id: tech81
    title: TECH 8.1 章
  - resource: docs/SPEC.md
    id: spec6
    title: SPEC 6 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

| ノード名 | 種類 | 用途 |
|---|---|---|
| `Neck` | ボーン | 首の回転 |
| `Head` | ボーン | 頭の回転 |
| `FaceAnchor` | `Head` の子の空ノード | 顔メッシュを付ける位置・向き・大きさ |
| `CamWide` / `CamHost` / `CamGuest` | スタジオ側の空ノード | [カメラワーク](/spec/auto-camera.md)の 3 カット |
| `SeatHost` / `SeatGuest` | スタジオ側の空ノード | アバターを置く位置 |

- コード側は常にこの名前で探す。足りないときは不足ノード名を含むエラーにする（`findRequiredNodes`、[T-005](/milestones/m0/t-005.md)）
- 仮モデル（箱の胴体 + 球の後頭部）も同じ名前のノードを持たせる
- 自作モデルの必須条件は「座りポーズ」「首と頭のボーン」「`FaceAnchor`」の 3 つだけ。顔はカメラ映像が入るので、モデルの頭は後頭部と髪だけでいい
