---
type: Design
title: 音声と録画の実装
description: Web Audio の配線、話者判定の音量の取り方、MediaRecorder の設定。
tags: [audio, web-audio, recording, camera]
sources:
  - resource: docs/TECH.md
    id: tech67
    title: TECH 6.2・7 章
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-14T00:00:00Z }
---

仕様は [収録](/spec/recording.md)・[自動カメラワーク](/spec/auto-camera.md)。

図は `docs/TECH.md` 7 章。要点：

- **自分のマイクと相手の声は録画用にだけつなぐ**（マイクはハウリング防止、相手の声は `<audio>` で鳴る）。BGM は「BGM バス」から スピーカーと録画の両方へ
- 映像は 3D canvas ではなく**合成 canvas**（1280×720 固定、`studio.render()` 直後に 3D の絵 + テロップを描く）を `captureStream(30)` で録る
- **司会が録画の可否を決める**（`rec:consent` / `rec:decision`）。開始順は DataChannel の順序保証に依存。詳細は TECH 7 章
- BGM は両端でローカル再生（[判断](/decisions/bgm-local-playback.md)）
- 話者判定：司会側で自分のマイクと相手の受信音声をそれぞれ `AnalyserNode` に通して RMS を取る。決めたカットは `camera` で送る（[メッセージ](/tech/datachannel-messages.md)）
- **Chrome の落とし穴**：受信した WebRTC 音声を Web Audio に流すとき、そのストリームを `<audio>` 要素にも付けておかないと音が流れてこないことがある。受信音声は常に `<audio>`（ミュートしない再生用）にも付ける
- **iOS の落とし穴**：マイクを使っている間、相手の声が受話口から小さく鳴ることがある。カメラ・マイクを取る前に `navigator.audioSession.type = 'play-and-record'`（Safari 17+）にしている（`web/src/app/audioSession.ts`）。効果は実機で未確認

# MediaRecorder

- MP4 だけ（形式の順番は TECH の録画の節）。`start(1000)` でチャンクを貯めて最後に Blob 化
- `MediaRecorder` 非対応の端末は録画なしで続行（通知で知らせる）
