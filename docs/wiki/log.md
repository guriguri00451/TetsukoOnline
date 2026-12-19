# 変更履歴

## 2026-12-19（M5.5 ゲストのネタパーツ）

- 人間判断：パーツをネタ全振りに入れ替える（髪 7・服 7・帽子 5・メガネ 3）。手に持つもの 5 を新しい枠として足す。既存の ID は消してよい（保存キーは `v1` のまま）。
- [着せ替えパーツの約束](/tech/guest-parts-contract.md)に `HandAcc_*`（`Torso` の子）と `hatLift`（`Hair_<id>` の extras。帽子類は表示中の髪の分だけ上がる）を追加。[スタジオとアバターの見え方](/spec/studio-and-avatar.md)・[ロードマップ](/milestones/roadmap.md)（M5.5・T-551〜T-555）・[未決事項](/open-questions.md)を更新。SPEC 6.4・8 章と TECH 8.3 章も合わせた。
- 実装との差：`guest-parts.glb` は約 2.0 万三角形・約 1.1MB（M5 の約 1.2 万・685KB から増えた）。
- 人間の確認待ち（髪・服の見分け・寄りカメラで帽子と手の小物が切れないか・鼻メガネの位置）は[未決事項](/open-questions.md)に記載。

## 2026-12-19（M5 ゲストの着せ替え）

- 人間判断：ゲストは顔以外（髪・服・アクセサリー・体型・背・肌）を選べる。司会は徹子で固定。パーツは Blender で徹子 V3 の作風に合わせる。見た目は localStorage に保存。
- 新規：[着せ替えパーツの約束](/tech/guest-parts-contract.md)。[スタジオとアバターの見え方](/spec/studio-and-avatar.md)・[画面と遷移](/spec/screens.md)・[メッセージ](/tech/datachannel-messages.md)（`guest:look`）・[ロードマップ](/milestones/roadmap.md)（M5・T-501〜T-507）を更新。
- 実装との差：トップに「徹子 / ゲスト」のプレビュー切替ボタンを足した（役割選択がトップに無かったため）。`guest-parts.glb` に約束外の `Bottom`（ズボン・靴）がある。
- 人間の確認待ち（リロード保持・2 ウィンドウ・メガネ位置・寄りカメラ・髪型の見分け）は[未決事項](/open-questions.md)に記載。

## 2026-12-19（M4 公開準備）

- 人間判断：名称は「徹子の部屋オンライン」「徹子（司会）」のまま変えない。OP BGM・セットのオリジナル化は M4 から外す。体モデル本体はこれから作り、M4 ではローダーまで。[リスク](/spec/risks.md)・[ロードマップ](/milestones/roadmap.md)に反映。
- 非対応の判定を「iOS / iPadOS と、`getUserMedia`・WebGL・`RTCPeerConnection` のどれかが無いブラウザ」にした。Chrome かどうかは UA で見ない。
- [ノード名の約束](/tech/avatar-node-contract.md)に glb の置き場所（`web/public/models/avatar.glb`）・「無い」の判定・原点は座面（m・Y-up）・失敗時に止める挙動を追加（T-402）。
- [画面と遷移](/spec/screens.md)：入口 4 画面、スタジオをタイトルから描く、「相手が退出しました」を 4 秒出す（T-401・T-403・T-404）を実装済みとして SPEC 3.1 章に合わせた。

## 2026-12-17（画面と遷移・下書き）

- 新規：[画面と遷移](/spec/screens.md)（SPEC 3.1 章）。完成形の画面一覧と遷移図。タイトル画面・カメラが使えないときの画面・非対応ブラウザの案内・「相手が退出しました」の通知を追加。
- PC 基準で作り、Android は崩れずに操作できれば十分とした（[非機能要件](/spec/risks.md)）。
- ハッカソン版は利用規約を作らないことにした。同意の取り消しは「本公開するときに決める」へ移した（[収録](/spec/recording.md)・[未決事項](/open-questions.md)）。
- 「イヤホン推奨」を出す場所をトップからタイトル画面に変えた。

## 2026-12-17（M3.5 収録）

- 同意（番組の前・10 秒・無回答は NG）、録画に入るもの、途切れ時の保存、`rec:consent`/`rec:decision`、合成 canvas を [収録](/spec/recording.md)・[音声と録画の実装](/tech/audio-recording.md)・[メッセージ](/tech/datachannel-messages.md)に反映。

## 2026-12-14（整理）

- 仕様寄りに再構成。`concepts/` を `spec/`（仕様）と `tech/`（技術）に分け、index を体験の流れ順に並べ替えた。
- 新規：[スタジオとアバターの見え方](/spec/studio-and-avatar.md)。概要に「体験の芯」を追加。
- 仕様ページから実装の細部（コーデック、Chrome の音声の落とし穴、時計同期、`matchPairs`）を tech 側へ移した。`audio-routing` は [音声と録画の実装](/tech/audio-recording.md) に改名。
- `risks` を [非機能要件とリスク](/spec/risks.md) に広げ、未決事項に仕様側の「仮」の項目を足した。

## 2026-12-14

- OKF v0.2 形式で Wiki バンドルを新規作成。`docs/SPEC.md`・`docs/TECH.md`・`docs/architecture/architecture.md`・`PLAN.md` の内容を概念ごとに分割して取り込んだ。
- `PLAN.md` に T-009 は載っていない（T-010 の依存先として名前だけ出てくる）。Wiki にも T-009 のページは作っていない。
