---
okf_version: "0.2"
---

# 徹子の部屋オンライン 開発 Wiki

[Open Knowledge Format](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md) v0.2 のバンドル。一次資料は `docs/SPEC.md`・`docs/TECH.md`・`PLAN.md`。**仕様（何を体験させるか）を中心に読める構成**にしていて、技術ページは仕様から必要なときに辿る位置づけ。書き方は [このWikiの運用](/wiki-guide.md)。

## まず読む

- [プロジェクト概要](/overview.md) — コンセプト・体験の芯・決定事項
- [未決事項](/open-questions.md)
- [ロードマップ](/milestones/roadmap.md)

## 仕様

体験の流れ順。

1. [ユーザーフロー](/spec/user-flow.md) — タイトル → トップ（役割選択）→ 待機 → 本編 → 保存
   - [画面と遷移](/spec/screens.md) — 完成形の画面一覧と遷移図（PC 基準）
2. [マッチング](/spec/matching.md) — 誰と誰が組まれるか
3. [番組構成](/spec/show-structure.md) — 約 3 分・3 コーナーとお題
4. [ゲスト紹介のカンペ](/spec/cue-card-intro.md) — 初見読み上げと OP BGM
5. [自動カメラワーク](/spec/auto-camera.md) — 引き / 司会寄り / ゲスト寄り
6. [スタジオとアバターの見え方](/spec/studio-and-avatar.md) — 相手に何が見えるか
7. [収録・アップロード](/spec/recording.md) — 同意と YouTube
8. [非機能要件とリスク](/spec/risks.md) — 性能目標・対象ブラウザ・公開前の注意

## 設計判断

仕様に効いている判断。

- [顔は送信側で UV 展開してから送る](/decisions/sender-side-uv-unwrap.md) — 顔以外が映らない理由
- [サーバは映像・録画を持たない](/decisions/server-stores-nothing.md)
- [口の形はメッシュ変形で補う](/decisions/mouth-via-mesh-deformation.md)
- [BGM は両端でローカル再生する](/decisions/bgm-local-playback.md)

## 技術（参照用）

- 全体：[技術スタック](/tech/tech-stack.md) · [リポジトリ構成](/tech/repo-layout.md) · [構成図](/tech/architecture-diagrams.md)
- 顔・3D：[UV 展開](/tech/uv-unwrap.md) · [頭部姿勢](/tech/head-pose.md) · [口まわりの表情](/tech/mouth-expression.md) · [顔メッシュの描画](/tech/face-mesh-rendering.md) · [ノード名の約束](/tech/avatar-node-contract.md) · [着せ替えパーツの約束](/tech/guest-parts-contract.md)
- 通信：[シグナリングと Lobby](/tech/signaling-lobby.md) · [WebRTC](/tech/webrtc.md) · [DataChannel メッセージ](/tech/datachannel-messages.md)
- 音声・録画：[音声と録画の実装](/tech/audio-recording.md)
- 運用：[インフラとデプロイ](/tech/deployment.md) · [性能の見積もりと測り方](/tech/performance.md)

## 進行

- M0 のタスク：[T-001](/milestones/m0/t-001.md) · [T-002](/milestones/m0/t-002.md) · [T-003](/milestones/m0/t-003.md) · [T-004](/milestones/m0/t-004.md) · [T-005](/milestones/m0/t-005.md) · [T-006](/milestones/m0/t-006.md) · [T-007](/milestones/m0/t-007.md) · [T-008](/milestones/m0/t-008.md) · [T-010](/milestones/m0/t-010.md)
- [変更履歴](/log.md)
