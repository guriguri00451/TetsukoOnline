---
type: Risk
title: 非機能要件とリスク
description: 性能目標・対象ブラウザ・やらないこと、公開前に片付ける名称・著作権・同意の問題。
tags: [risk, legal, copyright, nfr]
sources:
  - resource: docs/SPEC.md
    id: spec7
    title: SPEC 2・7 章
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-14T00:00:00Z }
---

# 非機能要件

- **性能目標**：Chrome 最新版で顔テクスチャ送信 30fps、P2P 遅延 300ms 以内（測り方は [性能](/tech/performance.md)）
- **対象ブラウザ**：Chrome（PC / Android）のみ。iOS は Chrome でも中身が WebKit なので対象外とし、将来検討。画面は PC を基準に作り、Android は崩れずに操作できれば十分（[画面と遷移](/spec/screens.md)）
- **ハッカソンで入れないもの**：アカウント、大量アクセス対策、通報、生配信

# 公開前のリスク

- **名称・意匠**：実在の番組名・ロゴ・テーマ曲・セットの完コピ・実在人物の似顔は、公開すると商標・肖像権の問題になりうる。開発中の仮称としては使うが、**公開前に名称とセットのデザインをオリジナルにする**（M4。[ロードマップ](/milestones/roadmap.md)）
- **本家の曲**：Content ID に引っかかるので使わない（[カンペと BGM](/spec/cue-card-intro.md)）
- **収録の同意**：知らない人の顔が YouTube に載る。双方同意のときだけ録画する（[収録](/spec/recording.md)）。利用規約はハッカソン版では作らない
