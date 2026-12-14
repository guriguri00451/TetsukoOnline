---
type: Spec
title: 収録・アップロード
description: 双方同意のときだけブラウザ内で録画し、WebM をダウンロードして YouTube へは手動で上げる仕様。
tags: [recording, consent, youtube]
sources:
  - resource: docs/SPEC.md
    id: spec63
    title: SPEC 6.3 章
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-14T00:00:00Z }
---

# 同意（必須）

- 知らない人の顔が YouTube に載るので、**双方が「収録 OK」のときだけ録画ボタンを出す**。片方が NG ならその回は収録なしで進める
- 収録 OK 同士が優先して組まれる（[マッチング](/spec/matching.md)）
- 番組冒頭に「この番組は収録されています」を表示。録画中は相手の画面にも「収録中」が出る
- 一度ダウンロードされた動画はこちらから消せないので、同意は録画前に取る。取り消しの扱いは利用規約で定める

# 録画

- 画面に映っている番組（3D スタジオ）と、自分・相手の声と BGM がそのまま動画になる。サーバでは録画しない（[方針](/decisions/server-stores-nothing.md)）
- 両方とも自分の端末で録れる。自分の顔は遅延なしできれいに、相手の顔は回線次第で画質が落ちる

# YouTube へ

- MVP：WebM をダウンロードさせ、ユーザーが自分で上げる。サーバも OAuth も不要
- 将来：YouTube Data API で直接。`youtube.upload` 権限は Google の審査が必要で、**審査前のアプリから上げた動画は強制的に非公開**になる。審査コストに見合うかで判断

録画形式やミックスの実装は [音声と録画の実装](/tech/audio-recording.md)。
