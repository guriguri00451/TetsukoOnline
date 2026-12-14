# 変更履歴

## 2026-12-14（整理）

- 仕様寄りに再構成。`concepts/` を `spec/`（仕様）と `tech/`（技術）に分け、index を体験の流れ順に並べ替えた。
- 新規：[スタジオとアバターの見え方](/spec/studio-and-avatar.md)。概要に「体験の芯」を追加。
- 仕様ページから実装の細部（コーデック、Chrome の音声の落とし穴、時計同期、`matchPairs`）を tech 側へ移した。`audio-routing` は [音声と録画の実装](/tech/audio-recording.md) に改名。
- `risks` を [非機能要件とリスク](/spec/risks.md) に広げ、未決事項に仕様側の「仮」の項目を足した。

## 2026-12-14

- OKF v0.2 形式で Wiki バンドルを新規作成。`docs/SPEC.md`・`docs/TECH.md`・`docs/architecture/architecture.md`・`PLAN.md` の内容を概念ごとに分割して取り込んだ。
- `PLAN.md` に T-009 は載っていない（T-010 の依存先として名前だけ出てくる）。Wiki にも T-009 のページは作っていない。
