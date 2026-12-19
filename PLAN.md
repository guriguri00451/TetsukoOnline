# PLAN — Issue 消化（#2〜#7、2026-12-19 コードレビュー由来）

M6 の計画は git 履歴（`018c7bb` 時点の PLAN.md）を参照。T-603〜T-607 は人間の見た目確認待ちのまま。

- 統合用ブランチ：`orch/issues-1219`（`orch/m6-2` の `018c7bb` から）
- Issue ごとにコミット（マージコミット）を分ける。Issue をまたいだコミットにしない
- 優先順：bug（#2→#4→#5→#3→#6）→ その他（#7）。#3・#6・#7 は承認・回答待ち
- `web/src/main.ts` は I2-01・I5-03・I6-02 が触るので**同時に振らない**（この順に直列）

## 共通の完成の条件
`npm run lint && npm run typecheck && npm test && npm run build` が終了コード 0。テストを消す・緩めることはしない

---

## #2 FaceTracker の例外で追跡が無音停止（すぐやる）

### I2-01 processFrame の例外で stop＋onError 通知
- 種類：logic
- やること：`FaceTracker` のコンストラクタに `onError(error: unknown)` を追加。`scheduleNextFrame` のコールバックで `processFrame` を try/catch し、例外時は `stop()` → `onError(error)` → 再スケジュールしない。`main.ts` で `onError` を `showFatalError(errorElement, '顔の追跡が止まりました', error)` に繋ぐ
- 触ってよいファイル：`web/src/face/tracker.ts`、`web/src/face/tracker.test.ts`（新規）、`web/src/main.ts`（FaceTracker 生成箇所のみ）
- 完成の条件：共通＋`npm test -- tracker` に「detectForVideo が throw すると stop され onError が 1 回呼ばれ、次フレームを要求しない」「正常時は次フレームを要求する」がある
- 依存：なし
- 状態：ready

## #4 ゲスト身長の Y スケールで頭がシアー変形（すぐやる）

### I4-01 身長を Torso のスケール＋Neck の位置で表現する
- 種類：logic
- やること：ルートは `scale(1,1,1)`、`Torso` だけ Y に `heightScale` を掛ける（既存の buildScale の X/Z と合成）。`Neck` は `scale(1,1,1)` のまま、初回に `userData.baseY` を保存して `position.y = baseY * heightScale`（※ Neck が Torso の子なら二重に効くので、親子関係を見て正しい方を選び、報告に書く）。`guestAvatar.ts:346` のコメントを実装に合わせる
- 触ってよいファイル：`web/src/studio/guestAvatar.ts`、`web/src/studio/guestAvatar.test.ts`
- 完成の条件：共通＋`npm test -- guestAvatar` に「height=0/2 でルートと Neck の scale が (1,1,1)」「同じ look を 2 回・別の height を交互に適用しても Neck の位置が累積しない」「Head を pitch/roll 回転させたときの world 行列の基底ベクトルが直交（シアー無し）」がある
- 依存：なし
- 状態：ready

### I4-02 身長変更後に CamGuest の注視点を更新する
- 種類：logic
- やること：ゲストの見た目適用後に、実際の FaceAnchor 位置から `CamGuest` を置き直す関数を `cameras.ts` に追加し、適用箇所から呼ぶ
- 触ってよいファイル：`web/src/studio/cameras.ts`、`web/src/studio/cameras.test.ts`、呼び出し箇所（main.ts 以外で済まない場合は ask で質問）
- 完成の条件：共通＋`npm test -- cameras` に「顔位置を変えて置き直すと CamGuest が新しい顔を向く」がある
- 依存：I4-01
- 状態：pending

## #5 異常系・リソース解放（すぐやる）

### I5-01 ShowRecorder.stop がハングしない
- 種類：logic
- やること：`stop()` で `onerror`・`recorder.stop()` の例外・5 秒タイムアウトを扱い、どれでも蓄積済み Blob で resolve。終わったらハンドラとタイマーを外す
- 触ってよいファイル：`web/src/record/recorder.ts`、`web/src/record/recorder.test.ts`
- 完成の条件：共通＋`npm test -- recorder` に onerror／stop の throw／タイムアウト（fake timers）の 3 ケース
- 依存：なし
- 状態：ready

### I5-02 peer.ts の close 後再接続・bitrate 失敗・send 例外
- 種類：logic
- やること：`isClosed` ガードで close 後に queue のタスクが `RTCPeerConnection` を作らない。`limitVideoBitrate` の失敗は `console.warn` で続行し SDP を送る。`sendPeerMessage` の `InvalidStateError` を catch して警告ログ
- 触ってよいファイル：`web/src/net/peer.ts`、`web/src/net/peer.test.ts`（新規。RTCPeerConnection はモック）
- 完成の条件：共通＋`npm test -- peer` に上の 3 点それぞれのテスト
- 依存：なし
- 状態：ready

### I5-03 FaceLandmarker 初期化失敗時にカメラを止める
- 種類：logic
- やること：`main.ts` のカメラ起動〜`newTracker.start()` の catch で、`cameraStream` の全トラックを `stop()`、`video.srcObject = null`。テストできるよう停止処理を小さな関数（例 `web/src/app/cameraStream.ts` の `releaseCameraStream`）に切り出す
- 触ってよいファイル：`web/src/main.ts`（該当 catch のみ）、`web/src/app/cameraStream.ts`・`.test.ts`（新規）
- 完成の条件：共通＋`npm test -- cameraStream` に「全トラックの stop が呼ばれ srcObject が null」
- 依存：I2-01（main.ts が重なるため）
- 状態：pending

## #3 Worker WebSocket の Origin 検証・接続上限・レート制限（承認待ち・Opus 最終レビュー対象）

### I3-01 Origin 検証
- 種類：logic
- やること：`/ws` で `Origin` が `url.origin` または env `ALLOWED_ORIGINS`（カンマ区切り。ローカルは `.dev.vars` ではなく `wrangler.jsonc` の `vars` に `http://localhost:5173` を書く）に一致しなければ 403。Origin 無しも 403。判定は純関数 `isAllowedOrigin` に切り出す
- 触ってよいファイル：`worker/src/index.ts`、`worker/src/origin.ts`・`.test.ts`（新規）、`worker/wrangler.jsonc`（vars のみ）
- 完成の条件：共通＋`npm test -- origin` に一致／不一致／無し／許可リスト一致の境界
- 依存：なし
- 状態：pending（承認待ち）

### I3-02 接続数上限・不正メッセージ切断・レート制限
- 種類：logic
- やること：`MAX_CONNECTIONS = 200` 超過で 503。接続ごとに不正メッセージ 5 回で `close(1008)`。メッセージは 1 秒 30 件を超えたら `close(1008)`（signal の ICE 候補が連続するので余裕を持たせる）。判定は純関数（`worker/src/limits.ts`）に切り出す
- 触ってよいファイル：`worker/src/lobby.ts`、`worker/src/limits.ts`・`.test.ts`（新規）
- 完成の条件：共通＋`npm test -- limits` に上限ちょうど／+1、不正 4 回／5 回、レートの境界
- 依存：なし（I3-01 とファイルは重ならない）
- 状態：pending（承認待ち）

## #6 M6 UI・録画テロップ仕上げ（承認待ち・ui は needs-human-review で止める）

### I6-01 録画テロップを画面デザインに揃える
- 種類：ui
- やること：`compositor.ts` の描画をクリーム地＋金枠＋明朝に。色・フォントは `tokens.css` のカスタムプロパティを `getComputedStyle` で読み、フォールバック値付き。`ENDING_TEXT` 等を画面側と共有定数化
- 触ってよいファイル：`web/src/record/compositor.ts`・`.test.ts`、共有定数の置き場（新規 1 ファイル）と、それを使う UI 側の参照箇所
- 完成の条件：共通＋`npm test -- compositor` にトークン取得とフォールバック
- 見た目の条件：録画ファイルのテロップを人間が確認
- 依存：なし
- 状態：pending（承認待ち）

### I6-02 #debug を DEV か ?debug=1 のときだけ表示
- 種類：ui
- やること：表示判定を純関数（`shouldShowDebug(isDev, search)`）にして、false なら `hidden` にしてテキスト更新もしない
- 触ってよいファイル：`web/src/ui/debugOverlay.ts`・`.test.ts`、`web/src/main.ts`（#debug 周りのみ）
- 完成の条件：共通＋`npm test -- debugOverlay` に 4 通り（DEV/本番 × debug=1 有無）
- 依存：I5-03（main.ts が重なるため）
- 状態：pending（承認待ち）

### I6-03 着せ替えの色選択を見えるようにする
- 種類：ui
- やること：（人間の回答待ち：スウォッチに戻す／select の横に色チップ）
- 触ってよいファイル：`web/src/ui/lookEditor.ts`・`.test.ts`、`web/src/styles/look-editor.css`
- 完成の条件：共通＋`npm test -- lookEditor` に「選択中の色がチップ（またはスウォッチの選択状態）に反映される」
- 見た目の条件：`/` の着せ替えを 375px と 1280px で
- 依存：なし
- 状態：pending（質問中）

### I6-04 狭幅でパネルと鏡が重ならない
- 種類：ui
- やること：`@media (max-width: 960px)` 等で `#lobby-form`・`#look-editor`・`#mirror` の配置と高さを調整
- 触ってよいファイル：`web/src/styles/lobby.css`、`web/src/styles/look-editor.css`
- 完成の条件：共通
- 見た目の条件：`/` の待機・着せ替えを 375px／768px／1280px で
- 依存：I6-03（look-editor.css が重なるため）
- 状態：pending（承認待ち）

## #7 Minor / Refactor まとめ（質問中）
範囲が広く（m-1〜m-8、S-1〜S-5）、S-1 の main.ts 分割は他タスクと全面的に衝突する。どこまでやるか決まってからタスク化する
