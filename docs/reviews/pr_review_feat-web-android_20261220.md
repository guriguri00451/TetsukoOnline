# PR レビュー: guriguri00451/feat-web-android

+221 / -6、6 ファイル（`main..HEAD` の 2 コミット）。Android 横持ち対応（#13）と start-tunnel.sh の unbound 修正。

## マージ判定: APPROVE（軽微な指摘のみ）

lint・typecheck・テスト 826 件は通過。CSS 中心で、既存の画面ロジックには手を入れていない。実機確認は別途必要。

## 指摘

- 🟡 [COULD] `#mirror-flip` は PC のトップのプレビュー中にも出る（`web/src/main.ts:474`）。PC の表示が増えるので、PC では出さないなら `pointer: coarse` で絞る。
- 🟡 [COULD] 鏡像ボタン・フルスクリーン・`focusin` の追加分にテストが無い。DOM 依存で既存のテスト構成に載せにくいため、実機確認で代替。
- ❓ [NIT] `#mirror-flip`（右下）と `#lobby-skip`（右下）は同じ位置。同時に出る場面があれば重なる。トップのプレビュー中に `#lobby-skip` が出ないことは確認していない。

## 影響範囲

- `mobile.css` は `max-height: 500px` の横画面と `portrait + coarse` に限定。PC（高さ 500px 超・マウス）は `#rotate-guide { display: none }` と `#mirror-flip` 以外変わらない。
- `scene.ts` は `pointer: coarse` のときだけ pixel ratio が 1.5 になる。`matchMedia` が無い環境（テスト）では従来どおり 2。
- 破壊的変更: なし。
