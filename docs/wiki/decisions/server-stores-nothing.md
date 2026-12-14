---
type: Decision
title: サーバは映像・録画を持たない
description: サーバの責務をマッチングと SDP 中継に限り、映像・音声・録画・個人入力を載せない方針。
tags: [privacy, server, architecture]
status: stable
sources:
  - resource: docs/SPEC.md
    id: spec4
    title: SPEC 4 章
  - resource: docs/TECH.md
    id: tech5
    title: TECH 5.4・9 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

# 決定

サーバが持つのは「マッチングと SDP の中継」だけ。映像・音声・録画ファイルは通らない（TURN 経由時を除く）。DB もストレージも持たない。

- 3D シーンは各クライアントがローカルで描画する
- 録画は各端末のブラウザ内（[収録](/spec/recording.md)）
- ゲストのプロフィールはサーバを通さず DataChannel で渡す（[メッセージ](/tech/datachannel-messages.md)）。サーバに個人の入力を一切載せないため
- ログに出すのは接続数・マッチ数・エラーだけ。プロフィールと IP アドレスは出さない（[デプロイ](/tech/deployment.md)）

# 効果

プライバシー上のリスクと運用コストの両方を小さくできる。無料枠で収まる見込みの根拠でもある。
