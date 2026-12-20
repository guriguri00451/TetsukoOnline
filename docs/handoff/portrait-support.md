# 引き継ぎ：スマホ縦持ち対応（issue 起票と設計）

## 依頼

#13（Android 横持ち対応、PR #15 でマージ済み）の続き。縦持ちでも遊べるようにしたい。ユーザーは UX にこだわりたい。
まず GitHub issue を起こし、設計を詰める。実装はその後。

## 現状（#15 時点）

- 縦持ちのタッチ端末は「画面を横向きにしてください」を全面表示して止めている（`web/src/styles/mobile.css` の `#rotate-guide`、`@media (orientation: portrait) and (pointer: coarse)`）
- 横持ち用は `(orientation: landscape) and (max-height: 500px)`（同ファイル）。既存の `max-width: 960px` 等のスタック用 CSS が `lobby.css` / `look-editor.css` / `show.css` にあり、縦対応の足場にできるかもしれない
- 鏡像切替ボタン（`#mirror-flip`）、フルスクリーン（「はじめる」押下で `requestFullscreen`）、`interactive-widget=resizes-content`、safe-area は導入済み

## 決まっていること

- 縦持ちは「画面は縦で操作し、録画は今まで通り 16:9（1280×720）」にする。縦動画にはしない（YouTube で Shorts 扱いになり、合成も作り直しになるため）
- 録画は `web/src/record/compositor.ts` の専用キャンバス（`RECORD_WIDTH` × `RECORD_HEIGHT`）で合成していて、画面の `#stage` を直接撮っていない。画面を縦にしても録画は壊れない（要実機確認）
- iOS / iPadOS は対象外のまま（SPEC 7 章）

## 未決（issue で詰める論点）

1. 縦の番組画面で 3D スタジオをどう見せるか（アバター 2 人の上下 2 分割／相手だけ大きく出す／その他）。`web/src/studio/scene.ts` の `camera.aspect = width / height` と `cameras` のカット定義が縦アスペクトで成立するか確認が要る
2. 縦持ちのとき、録画される 16:9 の絵をプレビューとして見せるか（見せないと撮れている絵が分からず不安になりそう、というのが作者の仮説）
3. 各画面（タイトル・トップ・待機・同意・番組・保存）の縦レイアウト。特に番組の字幕・カンペ・4 択・残り時間
4. 縦横の切替中（回転）の挙動。ゲーム中に回したらどうなるか

## 進め方（提案）

1. issue を起票する。題名案：`feat(web): スマホの縦持ちに対応する（録画は 16:9 のまま）`。上の「決まっていること」「未決」をそのまま本文にする
2. 論点 1・2 をユーザーと決める（UX が大きく変わるため、モックを見せるのが早い）
3. 決まったら実装。コミット前に `npm run lint && npm run typecheck && npm test`

## 注意

- 実機確認は `npm run start:tunnel`（HTTPS の URL が出る。実機は Android Chrome）
- 横持ちの #15 では、実機のフレームレートと PC の目視は未確認のまま。縦対応と合わせて確認してよい
- `docs/pr/`・`docs/reviews/` は #15 の作業ファイルで未コミット
- ユーザーへの返答は日本語、口調は落ち着いた同僚（CLAUDE.md 参照）
