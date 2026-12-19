---
type: Question
title: 未決事項
description: 仕様・技術設計で決まっていない項目の一覧。決まったらここから消して該当ページに反映する。
tags: [open-questions]
status: draft
sources:
  - resource: docs/SPEC.md
    id: spec9
    title: SPEC 9 章
  - resource: docs/TECH.md
    id: tech11
    title: TECH 11 章
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-19T00:00:00Z }
---

# 仕様

- OP BGM の本番曲（M4 の範囲外。それまでは仮の曲。[カンペ](/spec/cue-card-intro.md)）
- 徹子の体モデル（`avatar.glb`）の作り込み（M4 はローダーまで、V3 を置いてある。[ノード名の約束](/tech/avatar-node-contract.md)）
- セットのオリジナル化（M4 の範囲外。名称は変えないと決定済み。[リスク](/spec/risks.md)）
- 独自ドメイン（公開するときに決める）
- SP（夜）テーマ・3D の花との連動（M6 では作らない。SPEC 9 章）
- お題リストの中身（[番組構成](/spec/show-structure.md)）
- 各コーナーの秒数（テストプレイで調整）
- 番組中に「トップへ戻る」ボタンを置くか（[画面と遷移](/spec/screens.md)）
- YouTube へ直接アップロードするか（Google の審査コスト次第）

# 確認待ち（M5・人間が実機で見る）

- リロードしても着せ替えが保持されるか
- 2 ウィンドウで、ゲストの見た目が司会の画面のゲスト席に出るか
- メガネの位置が顔メッシュに合っているか（`FaceAcc_*` は canonical face の cm 座標。[約束](/tech/guest-parts-contract.md)）
- 寄りカメラで顔・髪・帽子が崩れず収まるか
- ネタパーツ（M5.5）：7 種の髪・7 種の服が正面で見分けられるか／寄りカメラで帽子・手の小物が切れないか／鼻メガネ（鼻・ひげは顔の映像の前に出る）が顔の映像に合っているか
- 徹子のプレビューが近すぎる（既存の挙動）

# 確認待ち（M6・人間が実機で見る）

- 全画面の見た目（1280px/375px・実機の通し。着せ替えパネルが 375px でフォームと重なる件）

# 本公開するときに決める

- 収録同意の取り消しの扱いと利用規約（ハッカソン版は作らない。[収録](/spec/recording.md)）

# 技術（いずれも実測で決める）

- yaw / pitch のしきい値（[UV 展開](/tech/uv-unwrap.md)）
- 姿勢の遅延量（[頭部姿勢](/tech/head-pose.md)）
- ビットレート
- DataChannel を 1 本のままでいけるか（[メッセージ](/tech/datachannel-messages.md)）
- MediaPipe の wasm とモデルの置き場所（CDN 固定 / `web/public/` 同梱）
