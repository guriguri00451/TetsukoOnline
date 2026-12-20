## 概要

Closes #13

Android（Chrome）を横持ちで最後まで遊べるようにする。縦持ちは「横向きにしてください」を出して止める（縦対応は別 issue）。

## 変更内容

- `web/src/styles/mobile.css`（新規）: 縦持ち案内、`(orientation: landscape) and (max-height: 500px)` 向けに各画面を 1 画面に収める。タップ領域 44px 以上、safe-area 対応
- `web/index.html`: `viewport-fit=cover` と `interactive-widget=resizes-content`、鏡像ボタン、縦持ち案内
- `web/src/main.ts`: 鏡像切替ボタン、入力欄フォーカス時の `scrollIntoView`、「はじめる」でフルスクリーン（失敗は無視）
- `web/src/studio/scene.ts`: タッチ端末の pixel ratio を 1.5 に制限（仮の値）
- `docs/SPEC.md`: 3.1 / 7 章を「Android は横持ちで遊べる」に更新
- `scripts/start-tunnel.sh`: ポート使用中メッセージで `$pid` が unbound になるのを修正

## 動作確認（AI検証済み）

- [x] `npm run lint && npm run typecheck && npm test` グリーン（826 passed）
- [x] Android 実機（横持ち）で操作できることを作者が確認

## ⚠️ 目視確認が必要（人間がマージ前に実施）

- [ ] 実機で タイトル → カメラ許可 → トップ → 待機 → 同意 → 番組 → 保存 を通して崩れない
- [ ] 縦持ちで案内が出て、横にすると消える
- [ ] 入力欄にフォーカスしてもソフトキーボードで隠れない
- [ ] PC（幅 1280px 前後）の表示が崩れていない
- [ ] 実機のフレームレート（足りなければ `MAX_PIXEL_RATIO_TOUCH` や推論解像度を下げる）

起動: `npm run start:tunnel` で HTTPS の URL を出し、実機で開く（TECH.md）。

## 関連

- issue #13: https://github.com/guriguri00451/TetsukoOnline/issues/13
- レビュー: `docs/reviews/pr_review_feat-web-android_20261220.md`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
