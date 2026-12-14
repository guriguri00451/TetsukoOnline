---
type: Spec
title: マッチング
description: 誰と誰が組まれるか（役割希望・収録可否の優先度と、待たせすぎ防止）。
tags: [matching]
sources:
  - resource: docs/SPEC.md
    id: spec3
    title: SPEC 3 章
  - resource: docs/TECH.md
    id: tech52
    title: TECH 5.2 章
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-14T00:00:00Z }
---

ランダム 1 対 1。招待リンクはない。待機中の人のペアごとに点数を付け、高い組から組む。

| 条件 | 扱い |
|---|---|
| 役割が両立しない（司会希望 × 司会希望 など） | 組まない |
| 司会希望 × ゲスト希望 | +2 |
| 「どちらでも」が入る組 | +1 |
| 両方とも収録 OK、または両方とも NG | +2 |
| 待機が 10 秒を超えた人を含む | 収録の一致を問わず組む |

- 「どちらでも」は足りない側に回る。「どちらでも」同士なら先に待っていた方が司会
- 収録の一致を優先するのは、片方 NG だと録画できない回になるため（[収録](/spec/recording.md)）
- スキップ（退出）すると相手は待機に戻る

実装（Lobby DO・純粋関数 `matchPairs`）は [シグナリングと Lobby](/tech/signaling-lobby.md)。
