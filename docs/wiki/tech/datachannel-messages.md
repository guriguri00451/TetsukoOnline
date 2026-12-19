---
type: Protocol
title: DataChannel メッセージ
description: P2P の DataChannel で流す JSON メッセージの種類・向き・内容と、受信時の安全対策。
tags: [datachannel, protocol, security]
sources:
  - resource: docs/TECH.md
    id: tech54
    title: TECH 5.4 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-19T00:00:00Z }
---

DataChannel は 1 本、reliable・ordered。型は `shared/protocol.ts`。

| type | 向き | 内容 |
|---|---|---|
| `pose` | 双方 | クォータニオン、平行移動、送信時刻。M1 で `jawOpen`・`mouthPucker`・`mouthSmile`（各 0〜1）を加える（[口まわり](/tech/mouth-expression.md)） |
| `face:lost` | 双方 | 顔を見失った。受信側は首を正面に戻す |
| `guest:profile` | ゲスト→司会 | [カンペ](/spec/cue-card-intro.md)用プロフィール（呼び名 20・肩書き 20・紹介 60 字まで）。チャネルが開いた直後に 1 回 |
| `guest:look` | ゲスト→司会 | 着せ替えの見た目（カタログの ID と色の番号だけ。[約束](/tech/guest-parts-contract.md)）。チャネルが開いた直後に 1 回。描画用で、カンペ用の `guest:profile` とは別。届くまで・不正なときは司会が既定の見た目で描く |
| `show:segment` | 司会→ゲスト | コーナー番号と、そのコーナーの残り ms。ゲストは受け取った値から自分の時計で残り時間を出す（5 分ならずれは気にならないので時計同期はしない） |
| `show:topic-choices` | 司会→ゲスト | 4 択の候補のお題 ID（お題トークの頭に 1 回） |
| `show:topic` | 司会→ゲスト | 司会が選んだ（または時間切れで決まった）お題 ID |
| `camera` | 司会→ゲスト | `wide` / `host` / `guest` |
| `rec:consent` | ゲスト→司会 | 収録の同意（`accepted`） |
| `rec:decision` | 司会→ゲスト | 録画するか（`isRecording`）。番組開始の直前。`rec:state` は使わない（停止は各自で止める） |

# 安全上の決まり

- プロフィールはサーバを通さない（[方針](/decisions/server-stores-nothing.md)）
- **受け取ったプロフィールは `textContent` で表示する。`innerHTML` 禁止**。相手の入力なので XSS の入口になる。長さも受信側で再チェックする

- `guest:look` も向きは受信側で検査する（司会だけが受ける）。中身は zod で検証した ID・番号だけで、自由な文字列は来ない

# 将来の分割

パケットロスで姿勢が詰まる（head-of-line blocking）のが目立ったら、姿勢専用に `ordered: false, maxRetransmits: 0` のチャネルを足す（[未決事項](/open-questions.md)）。
