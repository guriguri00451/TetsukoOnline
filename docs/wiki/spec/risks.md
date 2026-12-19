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
- **対象ブラウザ**：Chrome（PC / Android）を想定。iOS / iPadOS（UA が Macintosh でもタッチ点数 2 以上なら iPad）は Chrome でも中身が WebKit なので対象外とし、将来検討。それ以外は UA で Chrome かを見ず、`getUserMedia`・WebGL・`RTCPeerConnection` がそろえば通す（Edge・Firefox も可。2026-12-19 決定）。画面は PC を基準に作り、Android は崩れずに操作できれば十分（[画面と遷移](/spec/screens.md)）
- **ハッカソンで入れないもの**：アカウント、大量アクセス対策、通報、生配信

# 公開前のリスク

- **名称・意匠**：実在の番組名・ロゴ・テーマ曲・セットの完コピ・実在人物の似顔は、公開すると商標・肖像権の問題になりうる。開発中の仮称として使ってきたが、**2026-12-19 の人間判断で、名称は「徹子の部屋オンライン」「徹子（司会）」のまま変えない**（以前の「公開前にオリジナルにする」は外した）。セットのオリジナル化は M4 の範囲外で後回し（[ロードマップ](/milestones/roadmap.md)）。商標・肖像権のリスクが残ることは承知のうえ
- **本家の曲**：Content ID に引っかかるので使わない（[カンペと BGM](/spec/cue-card-intro.md)）
- **収録の同意**：知らない人の顔が YouTube に載る。双方同意のときだけ録画する（[収録](/spec/recording.md)）。利用規約はハッカソン版では作らない
