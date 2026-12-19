---
type: Spec
title: ユーザーフロー
description: タイトル画面から番組終了までの流れと、どの時点でも抜けられるルール。画面ごとの詳細は「画面と遷移」。
tags: [ux, flow]
sources:
  - resource: docs/SPEC.md
    id: spec3
    title: SPEC 3 章
  - resource: docs/SPEC.md
    id: spec31
    title: SPEC 3.1 章
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-14T00:00:00Z }
---

| # | 画面 | やること |
|---|---|---|
| 0 | タイトル | 説明と「ご利用にあたって」、「イヤホン推奨」（[理由](/decisions/bgm-local-playback.md)）→「はじめる」でカメラ許可 |
| 1 | トップ | 顔が貼られた自分のアバターをプレビュー |
| 2 | 役割選択（トップ内） | 「徹子（司会）/ ゲスト」の 2 択。ゲストのときだけ[プロフィール](/spec/cue-card-intro.md)を入力（収録 OK/NG は入力しない） |
| 3 | 待機 | [マッチング](/spec/matching.md)待ち。相手が見つかったら、番組の前に[収録の同意](/spec/recording.md)を確認（10 秒） |
| 4 | 本編 | 約 3 分の[番組](/spec/show-structure.md)。残り時間を表示 |
| 5 | 保存 | エンディング後、収録していれば動画の保存画面（[収録](/spec/recording.md)）→ トップへ |

- どの時点でも「退出（スキップ）」で即終了。収録していなければ相手は待機に戻り、収録していれば先に保存画面が出る（[収録](/spec/recording.md)）
- 通信が切れた場合も番組を終えて待機に戻る（作り直しはしない）
- アカウントはない（匿名）

画面ごとに何を出すか・どこへ遷移するかは [画面と遷移](/spec/screens.md)。
