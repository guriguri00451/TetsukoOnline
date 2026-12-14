---
type: Design
title: 口まわりの表情
description: jawOpen・mouthPucker・mouthSmile の 3 値で顔メッシュの口まわりの頂点を動かす仕組みと調整パラメータ。
tags: [face, mouth, mesh]
sources:
  - resource: PLAN.md
    id: plan
    title: T-007 / T-008 / T-010
  - resource: docs/SPEC.md
    id: spec5
    title: SPEC 5 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

判断の背景は [口の形はメッシュ変形で補う](/decisions/mouth-via-mesh-deformation.md)。

# 入力

`ExpressionWeights = { jawOpen, mouthPucker, mouthSmile }`（各 0〜1）。`mouthSmile` は `mouthSmileLeft` と `mouthSmileRight` の平均。見つからない blendshape 名はエラー。

# 変形（UV は変えない）

| 表情 | 動かし方 | 頂点の重み |
|---|---|---|
| あご（jawOpen） | あご側を下げる | 上唇側 0・下唇〜あご先 1・あごの付け根側は弱める |
| すぼめ（mouthPucker） | 口の中心へ横に寄せ、前に出す | 口の中心に近いほど強い |
| 笑顔（mouthSmile） | 口角を上に、外へ | 左右の口角（61・291）に近いほど強い |

口の中は黒い別グループで描き、濃さは `jawOpen` で決める（閉じていれば見えず、開くほど濃く。立ち上がりはなめらか）。三角形は内唇の輪の頂点だけで作られるものを抽出する。

# 調整用 URL パラメータ

リロードだけで調整できる。不正値は warn してデフォルトに戻す。

| パラメータ | 意味 |
|---|---|
| `?jawDrop=<cm>` | あごの最大下降量 |
| `?puckerX=` | 横に寄せる最大の割合（0〜0.8） |
| `?puckerZ=<cm>` | 前に出す最大量 |
| `?smileUp=<cm>` | 口角を上げる最大量 |
| `?smileX=<cm>` | 口角を外へ出す最大量 |

顔ロスト時は 3 値とも 0 に戻す。M1 では 3 値を `pose` に載せて送る（[メッセージ](/tech/datachannel-messages.md)）。

タスク：[T-007](/milestones/m0/t-007.md) · [T-008](/milestones/m0/t-008.md) · [T-010](/milestones/m0/t-010.md)
