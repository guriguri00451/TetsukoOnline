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

- 置き場所は `web/public/models/avatar.glb`（固定パス）。**原点は座面・単位 m・Y-up**。`CamWide` ほかのスタジオ側ノードはモデルに含めない
- 「無い」の判定は HTTP 404、または先頭 4 バイトが `glTF` でないこと（SPA フォールバックが無いファイルにも `index.html` を 200 で返すため）。無ければ `console.info` して仮モデル
- あるのに壊れている・必須ノード（`Neck`/`Head`/`FaceAnchor`）が無い・404 以外の非 OK（500 等）のときは、不足ノード名入りのエラーで起動を止める（黙って仮モデルに戻すと差し替えの失敗に気づけないため）
- glb は 1 回だけ読み、プレビュー・司会席・ゲスト席の 3 体は `SkeletonUtils.clone` で複製する。胴体の色分けは仮モデルだけ（glb は衣装で見分ける）
- コード側は常にこの名前で探す。足りないときは不足ノード名を含むエラーにする（`findRequiredNodes`、[T-005](/milestones/m0/t-005.md)）
- 仮モデル（箱の胴体 + 球の後頭部）も同じ名前のノードを持たせる
- 自作モデルの必須条件は「座りポーズ」「首と頭のボーン」「`FaceAnchor`」の 3 つだけ。顔はカメラ映像が入るので、モデルの頭は後頭部と髪だけでいい
