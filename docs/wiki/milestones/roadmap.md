---
type: Roadmap
title: ロードマップ
description: M0〜M5 のマイルストーンと完了条件、M0 の依存関係と承認時の確認事項。
tags: [milestones, plan]
sources:
  - resource: docs/SPEC.md
    id: spec8
    title: SPEC 8 章
  - resource: PLAN.md
    id: plan
    title: PLAN（M0）
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-19T00:00:00Z }
---

| # | 内容 | 完了条件 |
|---|---|---|
| M0 | ローカル顔メッシュ | 自分の顔が UV 展開されて 3D 顔メッシュに貼られ、頭の向きに追従する |
| M1 | 固定ルームで P2P | 2 ブラウザで相手の顔付きアバターがスタジオに表示され、会話できる |
| M2 | ランダムマッチング | 役割希望付きの待機キューで自動的に組まれる。スキップで次へ |
| M3 | 番組演出 | 約 3 分 3 コーナー、OP のカンペ紹介、お題 4 択、自動カメラ、エンディング |
| M3.5 | 収録 | 双方 OK のときだけ録画でき、WebM を YouTube に上げられる |
| M4 | 公開準備 | 画面一式（非対応・タイトル・カメラ許可・カメラが使えない・退出通知）がそろい、自作の体モデル（glb）をファイル差し替えだけで使える（ローダーまで）。名称は変えない。OP BGM・セットのオリジナル化は範囲外 |
| M5 | ゲストの着せ替え | ゲストが顔以外のパーツを選んで保存でき、司会の画面のゲスト席にも同じ見た目で出る。司会は徹子で固定 |

# M5（統合ブランチ `orch/m5`）

2026-12-19 に決まったこと：選べるのは髪・服・アクセサリー・体型・背・肌／パーツは Blender で徹子 V3 の作風に合わせて作る／司会は徹子で固定／見た目は localStorage に保存。

| タスク | 内容 | 状態 |
|---|---|---|
| T-501 | `shared/src/guestLook.ts`（カタログ・スキーマ・既定値・おまかせ）と `guest:look` | 統合済み |
| T-502 | `guest-parts.glb`（Blender。約 1.2 万三角形・685KB）。約束外の `Bottom` を追加 | 統合済み・見た目は人間確認待ち |
| T-503 | 着せ替えアバターの組み立て（仮パーツ・検証・マテリアル複製） | 統合済み |
| T-504 | 着せ替えパネルと保存（localStorage） | 統合済み |
| T-505 | `guest:look` の送受信（ゲストが 1 回送り、司会が受理） | 統合済み |
| T-506 | M5 統合（`main.ts` に結線。トップに徹子/ゲストのプレビュー切替ボタンを追加） | 統合済み・人間確認待ち |
| T-507 | docs 更新 | 本ページ |

約束と検証：[着せ替えパーツの約束](/tech/guest-parts-contract.md)。人間の確認待ち項目は[未決事項](/open-questions.md)。

# M4（統合ブランチ `orch/m4`）

2026-12-19 に決まったこと：名称は変えない／OP BGM・セットのデザインは M4 から外す／glb は「読み込みとノード検証」だけ先に作り、ファイルが無い間は仮モデルで動く。

| タスク | 内容 | 状態 |
|---|---|---|
| T-401 | 入口の画面（非対応・タイトル・カメラ許可・カメラが使えない）と判定ロジック | 統合済み |
| T-402 | glb アバターの読み込み（[ノード名の約束](/tech/avatar-node-contract.md)） | 統合済み |
| T-403 | 相手の退出・切断で待機に戻ったときの「相手が退出しました」通知（`onPeerLeft`） | 統合済み |
| T-404 | M4 統合（`main.ts` に結線。スタジオはタイトルから背景に描き、カメラ許可は「はじめる」の後） | 統合済み・人間確認待ち |
| T-405 | docs 更新 | 本ページ |

# M0（統合ブランチ `orch/m0`）

M0 の範囲は `web/` と `shared/`（空の `protocol.ts`）だけ。`worker/` と WebRTC は M1。カメラ・WebGL・MediaPipe が絡む部分は自動テストできないので、純粋関数に切り出してテストし、見た目は人間が確認する。

```
T-001 ─┬─ T-002 ─┬─ T-004 ─┐
       └─ T-003 ─┴─ T-005 ─┴─ T-006 → T-007 → T-008 → (T-009) → T-010
```

| タスク | 内容 | 状態 |
|---|---|---|
| [T-001](/milestones/m0/t-001.md) | モノレポ雛形 | completed |
| [T-002](/milestones/m0/t-002.md) | canonical face model を JSON 化 | completed |
| [T-003](/milestones/m0/t-003.md) | 頭部姿勢（純粋関数） | completed |
| [T-004](/milestones/m0/t-004.md) | 顔トラッキング + UV 展開 | completed |
| [T-005](/milestones/m0/t-005.md) | 仮アバターと顔メッシュ | completed |
| [T-006](/milestones/m0/t-006.md) | M0 統合 | completed |
| [T-007](/milestones/m0/t-007.md) | 口の開閉（jawOpen） | completed |
| [T-008](/milestones/m0/t-008.md) | 口の中を暗くする | completed |
| [T-010](/milestones/m0/t-010.md) | 口の表情（pucker・smile） | completed |

T-009 は `PLAN.md` に記載がない。

# 承認時に決めてほしいこと（PLAN より）

1. 未コミットの `docs/TECH.md` と `docs/architecture/` を `orch/m0` の最初のコミットに入れてよいか（ワーカーの worktree はコミット済みの内容しか見えないため）
2. MediaPipe の wasm・モデルの置き場所：CDN からバージョン固定（推奨）／`web/public/` に同梱
3. 見た目の確認はカメラが要るので、指示役のスクショ判定はビルド成功とページが開くことまで。実質の確認は人間

現時点の `git status` は clean で、1 は反映済みとみなせる。2・3 の最終決定は `PLAN.md` からは読み取れない（[未決事項](/open-questions.md)）。
