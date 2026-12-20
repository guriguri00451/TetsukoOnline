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

## #7 Minor / Refactor まとめ（承認済み：m-1〜m-8、S-2、S-3。S-1・S-4・S-5 は別 Issue に分ける＝今回やらない）
詳細は `docs/reviews/code-review-2026-12-19.html` の各項目（m-1〜m-8、S-2、S-3）。`web/src/main.ts` を触るのは I7-01・I7-02・I7-05 なので、この 3 つは同時に振らない。

### I7-01 CSS・鏡反転まわり（m-1, m-2, m-7）
- 種類：ui
- やること：m-1 鏡像反転を `body.is-mirror #stage` のクラス管理に統一（M キーのインライン transform を廃止。`main.ts:233-237`）。m-2 `tokens.css` 外の生の色コードをトークン化（`lobby.css:144-171`、`base.css:14,40,56,64`）。m-7 `record.css:8` の `top: 56px` ハードコードと、`show.css:54-60` の `#show-opening-title` と収録中表示の幅衝突を解消
- 触ってよいファイル：`web/src/styles/*.css`、`web/src/main.ts`（鏡反転の箇所のみ）
- 完成の条件：共通＋鏡反転のクラス切り替えが純関数/DOM テストで確認できる（既存テストがあれば維持）。`tokens.css` 以外に新しい生の色コードが無いこと（grep）
- 見た目の条件：待機・本編を 375px と 1280px で（確認方法は I6-04 と同じ静的ページでよい）
- 依存：なし
- 状態：ready

### I7-02 補間係数の dt 補正と smoothstep 共通化（m-4, S-2 の一部）
- 種類：logic
- やること：m-4 姿勢・表情の補間を `dt` 補正して 30/60/120Hz で追従速度を一定化（`app/headTarget.ts:66-74`、`app/expression.ts:10-20`、呼び出し側 `main.ts` に dt を渡す）。S-2 `smoothstep` の 3 重定義（`face/expression.ts`・`face/jaw.ts`・`face/mouth.ts`）を 1 か所に共通化
- 触ってよいファイル：`web/src/app/headTarget.ts`・`expression.ts`（と各 test）、`web/src/face/expression.ts`・`jaw.ts`・`mouth.ts`、共通化先の新規 1 ファイル（例 `web/src/face/math.ts`）、`web/src/main.ts`（dt を渡す箇所のみ）
- 完成の条件：共通＋「同じ経過時間なら 30/60/120Hz で収束量がほぼ等しい」テスト、smoothstep の定義が 1 か所
- 依存：I7-01（main.ts が重なるため）
- 状態：pending

### I7-03 unwrap.ts の完全解放と MediaPipe 版数テスト（m-5, S-3）
- 種類：logic
- やること：m-5 `FaceUnwrapper.dispose()` で `aUv`・`indexBuffer` を保持して解放、`linkProgram` 後に shader を `deleteShader`。S-3 `web/src/face/mediapipeConfig.ts` の `MEDIAPIPE_VERSION` と `web/package.json` の `@mediapipe/tasks-vision` 版が一致するテストを追加
- 触ってよいファイル：`web/src/face/unwrap.ts`（＋test）、`web/src/face/mediapipeConfig.ts`（＋新規 test）
- 完成の条件：共通＋dispose で各リソースの delete が呼ばれるテスト（WebGL はモック）、版数一致テスト
- 依存：なし
- 状態：ready

### I7-04 tablist のキーボード操作・ARIA（m-6）
- 種類：ui
- やること：`web/index.html:26-47` と `ui/lookEditor.ts:221-235` の `role="tablist"` に矢印キー（←→・Home・End）移動、roving `tabindex`、`aria-selected`、`aria-controls`/`aria-labelledby` 連携。host 時の空 `tabpanel` が残らないようにする
- 触ってよいファイル：`web/src/ui/lookEditor.ts`（＋test）、`web/index.html`（該当ブロックのみ）、`web/src/styles/look-editor.css`（フォーカス表示のみ）
- 完成の条件：共通＋矢印キーで選択が移動し tabindex が更新されるテスト、aria 属性のテスト
- 依存：なし（I6-03 は統合済み）
- 状態：ready

### I7-05 コード衛生・入力検証（m-8）
- 種類：logic
- やること：`app/callLogic.ts:3` の import ブロック途中の `type GuestLookMessage` を外へ。`app/consentFlow.ts:44` の `onAnswer` 内 `performance.now()` 直読みを時刻注入に統一。`main.ts:198` の `localStorage` ゲッターが `SecurityError` を投げても落ちないよう保護。`ui/lobbyScreen.ts:87` の `role === 'host'` 時の不要なバリデーションと DOM 更新を省く。`shared/src/protocol.ts:76-85` の `pose.translation` に値域チェックを追加（上限は既存の座標系から妥当な値を選び、根拠をコメントに書く）
- 触ってよいファイル：上記 5 ファイルと各 test、`web/src/main.ts`（localStorage の箇所のみ）
- 完成の条件：共通＋各項目の境界テスト（値域の上限ちょうど／超過、SecurityError、host 時にバリデーションしない）
- 依存：I7-02（main.ts が重なるため）
- 状態：pending

### I7-06 GLB ローダーの共通化（S-2）
- 種類：logic
- やること：GLB 読み込みが 3 箇所（`studio/avatarModel.ts`・`studio/guestAvatar.ts`・`studio/roomModel.ts`）で重複しているのを、共通のローダー関数 1 つにまとめる。挙動（キャッシュ・エラー文言・DRACO 等）は変えない
- 触ってよいファイル：上記 3 ファイルと各 test、共通化先の新規 1 ファイル
- 完成の条件：共通＋既存テストが全て通る（置き換えるテストは理由を報告）
- 依存：なし
- 状態：ready

### 今回やらない（別 Issue に分ける）
S-1（main.ts の責務分割）、S-4（Worker のタイマー稼働最適化・TURN 資格情報の共有）、S-5（I/O 境界モジュールの異常系テスト拡充）

---

# Issue #14 ゲスト入場演出（リグ＋OP カメラワーク）

統合用ブランチ：`orch/guest-entrance`（承認後に今のブランチから作る）。共通の完成条件 = `npm run lint && npm run typecheck && npm test` が通る。

## 決定事項（人間回答 2026-12-20）
- 紹介は**歩きながら**：台本（`buildOpeningScript`）の時刻は変えない。入場は台本と並行して進む
- 司会は座ったまま（リグ不要）。#10 は別 Issue。毎フレーム動かせるカメラの土台はタスク D1 で作る
- 袖の位置は指示役が決める（下記）

## 指示役が決めた叩き台（承認時に確認してほしい）
- 座標は glTF（+Z がカメラ側）。`WIDE_SHOT` は x≈-1.9〜2.6 しか映さない（ソファ座面 x=-0.97 は左端付近）ので、**画面左の外 x≈-3.4 から入る**
- 経路：(-3.4, z=1.0) → +X 方向へ歩く → テーブル（x≈-2.3 付近、z≈0.28 を中心に幅 1.3m）の手前（z≥0.9）を通る → 座面の右側 x≈-0.4 で向きを変え → 座面へ。テーブル回避の座標は C で実測して確定
- 時刻（OP 経過時間、すべて定数 1 か所に集約）：入場開始 3.0s → 着席動作開始 15.0s → 着席完了 18.0s。紹介（10.5〜31.5s）の途中で座る形
- カメラ：入場開始〜着席は `wide` から入場側へゆっくりパン → ゲストを追うドリー → 着席で `guest` 寄りへ。着席完了で自動切り替えに戻す。量は D2 で調整

## タスク

### I14-00 リグの約束・入場の尺を確定（指示役）
- 種類：logic（ドキュメント）
- やること：上記の叩き台と Issue のリグ案を `docs/wiki/tech/guest-parts-contract.md` に追記。A1 の判断項目（手ボーン有無・レストポーズ・HandAcc の扱い）は A1 の結果で追記
- 触ってよいファイル：`docs/wiki/tech/guest-parts-contract.md`
- 完成の条件：ボーン名・クリップ名（`Walk`/`SitDown`/`Seated`）・既存ノードの維持ルール・入場タイムラインの定数が書かれている
- 依存：なし
- 状態：ready

### I14-A1 Blender：ゲストにリグとスキンを入れる
- 種類：logic（Blender MCP）
- やること：`guest-parts` に Armature（`Hips`>`Spine`>`Neck`>`Head` ほか約束のボーン）を追加。`Torso`/`Body`/`Top_*`/`Bottom` をスキンメッシュ化しウェイトを塗る。レストポーズ・手ボーン・`HandAcc_*` の扱いを判断して約束に追記。着せ替え・体型スケールが効くことを確認
- 触ってよいファイル：`web/assets/GuestV1/*`
- 完成の条件：Blender で書き出した glb を three.js で読み、約束のボーンが揃い、既存ノード名・親子関係が保たれている（検証スクリプトまたは B の検証で確認）
- 依存：I14-00
- 状態：pending

### I14-A2 Blender：Walk / SitDown / Seated と glb 再生成
- 種類：logic（Blender MCP）
- やること：3 クリップを作る（`Walk` ループ、`SitDown` 立ち→着席 1 回、`Seated` 待機）。書き出しスクリプトを更新し `guest-parts.glb` を再生成
- 触ってよいファイル：`web/assets/GuestV1/*`、`web/public/models/guest-parts.glb`
- 完成の条件：glb にクリップ 3 つが入り、B の検証を通る。`npm test` が通る
- 依存：I14-A1、I14-B1
- 状態：pending

### I14-B1 アニメーション読み込みと検証、フォールバック
- 種類：logic
- やること：`validateGuestParts` を拡張し、不足ボーン・不足クリップをまとめてエラーにする（glb 自体が無い／アニメ無しは仮パーツにフォールバック、約束違反は起動を止める）。`SkeletonUtils.clone` 後に `AnimationMixer` を用意し、`setTime` で動かす API（クリップ名と時刻を渡す）を出す。フォールバックは「移動＋少し上下に揺れる」。テストはダミー Object3D と AnimationClip を内製して使う
- 触ってよいファイル：`web/src/studio/guestAvatar.ts`（＋test）、必要なら新規 1 ファイル
- 完成の条件：共通＋不足ボーン複数・不足クリップ複数が 1 回のエラーにまとまるテスト、アニメ無し glb とパーツ無しのフォールバックのテスト、`setTime` で位置が決まるテスト
- 依存：I14-00
- 状態：pending

### I14-C 入場タイムライン（純粋関数）
- 種類：logic
- やること：`web/src/show/guestEntrance.ts`（新規）に `elapsedMs` → `{ position, yawRad, clip, clipTimeSec, phase }` を返す関数。経路・時刻の定数を 1 か所に集約。テーブル回避を座標で検証。着席後の最終位置が `SEAT_LAYOUT.guest` と一致
- 触ってよいファイル：`web/src/show/guestEntrance.ts`、同 test
- 完成の条件：共通＋境界（0ms・入場開始・着席動作開始・着席完了・OP 終了）、連続性（フレーム間で位置が飛ばない）、最終位置一致、経路がテーブル矩形と交差しないテスト
- 依存：I14-00
- 状態：pending

### I14-D1 毎フレーム動かせるカメラの土台
- 種類：logic
- やること：キーフレーム（位置・注視点・時刻・イージング）を補間する純粋関数と、`scene.ts` から毎フレーム適用する仕組み。固定カットの `CameraCut` 切り替えと共存させ、解除すると元の固定カットへ戻る
- 触ってよいファイル：`web/src/studio/scene.ts`・`cameras.ts`（＋各 test）、新規 `web/src/studio/cameraPath.ts`（＋test）
- 完成の条件：共通＋補間（端・中間・範囲外のクランプ）、解除でカット復帰のテスト
- 依存：なし
- 状態：ready

### I14-D2 OP 用カメラの動きと CameraDirector の停止
- 種類：logic
- やること：`openingCameraPath(elapsedMs)`（入場に合わせた wide→パン→ドリー→guest 寄り）を D1 の仕組みで定義。OP 中は `CameraDirector` の結果を使わず、着席完了後に自動切り替えへ戻るための判定関数を用意（組み込みは E）
- 触ってよいファイル：`web/src/show/cameraDirector.ts`（＋test）、新規 `web/src/show/openingCamera.ts`（＋test）
- 完成の条件：共通＋OP 中は director が無効、着席完了で有効になるテスト、経路がゲストの位置（C の関数）を画角内に収めるテスト
- 依存：I14-D1、I14-C
- 状態：pending

### I14-E1 組み込み
- 種類：ui
- やること：`showRunner`／`scene`／`main.ts` で B・C・D2 をつなぐ。司会側・ゲスト側とも同じ `elapsedMs` から位置・クリップ・カメラを計算。顔映像・頭の向きは入場中も反映。通信は増やさない
- 触ってよいファイル：`web/src/app/showRunner.ts`・`main.ts`（＋test）、`web/src/studio/scene.ts`（接続箇所のみ）
- 完成の条件：共通＋`showRunner` のテスト（OP 経過時間ごとのゲスト位置・カメラ、着席後の自動切り替え復帰、glb なしでも動く）、`npm run build`
- 見た目の条件：`npm run dev` で OP を 0s・8s・16s・20s あたりで確認
- 依存：I14-A2、I14-B1、I14-C、I14-D2
- 状態：pending

### I14-E2 録画・実機確認（人間）
- 種類：ui
- やること：compositor の録画に入場とカメラの動きが映ること、司会・ゲスト両端末で同じタイミングで見えることを人間が確認。ワーカーは確認手順を `PROGRESS.md` に書く
- 依存：I14-E1
- 状態：pending（needs-human-review 想定）

## 実行順（同時 3 体まで）
1. I14-00（指示役）→ 並行で I14-D1
2. I14-A1 ∥ I14-B1 ∥ I14-C
3. I14-A2 ∥ I14-D2
4. I14-E1 → I14-E2
