---
type: Decision
title: BGM は両端でローカル再生する
description: BGM・ジングルを相手に音声で送らず、各端末で同時再生する理由。
tags: [audio, bgm]
status: stable
sources:
  - resource: docs/TECH.md
    id: tech7
    title: TECH 7 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

# 決定

BGM・ジングルは音声トラックに混ぜず、両端でローカル再生する。開始タイミングは `show:segment` で揃う（[メッセージ](/tech/datachannel-messages.md)）。

# 理由

- 相手のマイク越しに BGM を聞かずに済む
- 録画にきれいな音で入る（[音声ルーティング](/tech/audio-recording.md)）

# 注意

自分のマイクに BGM が回り込むと相手には二重に聞こえる。エコーキャンセルで消えない場合に備え、タイトル画面で「イヤホン推奨」と出す。
