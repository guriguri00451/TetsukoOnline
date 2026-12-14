---
type: Decision
title: 口の形はメッシュ変形で補う
description: UV が口を閉じた配置のため、口の開き・すぼめ・笑顔だけ blendshape を使ってメッシュを動かす。
tags: [face, mouth, blendshape]
status: stable
sources:
  - resource: docs/SPEC.md
    id: spec5
    title: SPEC 5 章 手順 3
  - resource: PLAN.md
    id: t007
    title: T-007 / T-010
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

# 背景

[UV 展開](/tech/uv-unwrap.md)は口を閉じた canonical 顔の配置に貼り直す。口を開けると口の中が細い唇の隙間に縮んで写り、メッシュが閉じたままだと元の大きさに戻せない。T-007 で人間が `/` で確認して判明した。

# 決定

blendshape は `jawOpen`・`mouthPucker`・`mouthSmile` の 3 つだけ使い、受信側が口まわりの頂点を動かす（UV は変えない）。まばたきなど他の表情は使わず、貼った映像にそのまま出す。仕組みは [口まわりの表情](/tech/mouth-expression.md)。

# 経緯

- T-007：`jawOpen` だけ使う方針を人間が決定（[T-007](/milestones/m0/t-007.md)）
- T-008：開いた口の中を黒くする（[T-008](/milestones/m0/t-008.md)）
- T-010：人間の要望で「ある程度の表情」まで広げ、すぼめと笑顔を追加（[T-010](/milestones/m0/t-010.md)）

# 代償

あごの下降量などは固定値の近似で、本人の口の形とは一致しない。
