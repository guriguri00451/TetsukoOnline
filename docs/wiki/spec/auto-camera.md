---
type: Spec
title: 自動カメラワーク
description: 話している人に合わせて「引き / 司会寄り / ゲスト寄り」が自動で切り替わる演出のルール。
tags: [camera, show]
sources:
  - resource: docs/SPEC.md
    id: spec6
    title: SPEC 6 章
  - resource: docs/TECH.md
    id: tech62
    title: TECH 6.2 章
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-14T00:00:00Z }
---

- カットは 3 つ：**引き / 司会寄り / ゲスト寄り**
- 片方が 0.8 秒以上しゃべり続けていたらその人に寄る。両方が同程度に話している・両方黙っている状態が続いたら引き
- **1 カットは最低 3 秒**保持してチカチカを防ぐ
- 判定と決定は司会側。ゲストの画面も同じカットになる
- エンディングは必ず引き（[番組構成](/spec/show-structure.md)）

実装（音量の取り方、カット位置のノード名）は [音声と録画の実装](/tech/audio-recording.md)・[ノード名の約束](/tech/avatar-node-contract.md)。
