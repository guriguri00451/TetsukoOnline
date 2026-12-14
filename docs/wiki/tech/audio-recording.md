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

```
自分のマイク ──────────────────────────────┐
相手の音声 ──┬──> スピーカー（destination）  ├──> MediaStreamDestination ──┐
BGM/ジングル ─┘                             │                             ├──> MediaRecorder
                                            ┘   3D canvas.captureStream(30) ┘
```

- **自分のマイクはスピーカーにつながない**（ハウリング防止）
- BGM は両端でローカル再生（[判断](/decisions/bgm-local-playback.md)）
- 話者判定：司会側で自分のマイクと相手の受信音声をそれぞれ `AnalyserNode` に通して RMS を取る。決めたカットは `camera` で送る（[メッセージ](/tech/datachannel-messages.md)）
- **Chrome の落とし穴**：受信した WebRTC 音声を Web Audio に流すとき、そのストリームを `<audio>` 要素にも付けておかないと音が流れてこないことがある。受信音声は常に `<audio>`（ミュートしない再生用）にも付ける

# MediaRecorder

- `video/webm;codecs=vp9,opus`、未対応なら `vp8,opus`。`start(1000)` でチャンクを貯めて最後に Blob 化
- WebM は duration が入らずシークできないプレーヤーがある。YouTube には問題なく上がるので MVP ではそのまま。必要なら `fix-webm-duration` 等で後処理
- 録画ボタンの表示判定には Worker が返す双方の収録可否を使う
