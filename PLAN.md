# PLAN — M4「公開準備」

目的：SPEC 3.1 章の完成形の画面（非対応／タイトル／カメラ許可／カメラが使えない／退出通知）をそろえ、自作の体モデル（glb）をファイル差し替えだけで使える状態にする。M3.5 の計画は git 履歴（`7be619e` 時点の PLAN.md）を参照。

- 統合用ブランチ：`orch/m4`（`orch/m3.5` の `7be619e` に、未コミットだった docs の下書き（SPEC 3.1 章・`docs/wiki/spec/screens.md` ほか）をコミットした上に作る）
- 範囲外（2026-12-19 人間の回答）：名称は「徹子の部屋オンライン」「徹子（司会）」のまま／OP BGM は仮曲のまま／セットのオリジナル化は後で／体モデル本体はこれから作る（M4 ではローダーまで）

## 決まったこと（2026-12-19）
1. 名称は変えない（`risks.md` の「公開前にオリジナルにする」は人間判断で外す。docs に記録する）
2. OP BGM・セットのデザインは M4 から外す
3. glb は「読み込みとノード検証」だけ先に作り、ファイルが無い間は仮モデルで動く

## 設計の要点（指示役が決めた。各タスクの前提）
- **glb の置き場所**：`web/public/models/avatar.glb`（固定パス）。「無い」の判定は、HTTP が 404 か、**先頭 4 バイトが `glTF` でない**こと（Vite・Workers の SPA フォールバックは無いファイルにも index.html を 200 で返すため、ステータスだけでは判定できない）。無ければ `console.info` して仮モデル。**あるのに壊れている・必須ノード（`Neck`/`Head`/`FaceAnchor`）が無い**ときは不足ノード名入りのエラーで起動を止める（黙って仮モデルに戻すと差し替えの失敗に気づけないため）
- glb は 1 回だけ読み、プレビュー・司会席・ゲスト席の 3 体は `SkeletonUtils.clone` で複製する。胴体の色分けは仮モデルだけ（glb は衣装で見分ける）
- **非対応の判定**：iOS / iPadOS（UA が Macintosh でも `maxTouchPoints > 1` なら iPad）と、`getUserMedia`・WebGL・`RTCPeerConnection` のどれかが無いブラウザを非対応にする。UA で Chrome かどうかは見ない（Edge など Chromium 系、機能がそろった Firefox も通す。2026-12-19 人間の回答）
- 3D スタジオはタイトルの時点から背景に描く（カメラ許可前はアバターに顔が無い状態）。カメラ許可・トラッカー起動はタイトルの「はじめる」を押してから
- 画面の切り替えは既存の `hidden` 属性方式に合わせる（ルーターは入れない）

## 依存関係

```
T-401 ──┐
T-402 ──┼─ T-404 ── T-405
T-403 ──┘
```
T-401・T-402・T-403 は触るファイルが重ならないので同時に振る（3 体）。

---

### T-401 入口の画面（非対応・タイトル・カメラ許可・カメラが使えない）
- 種類：ui
- やること：
  - `web/src/app/browserSupport.ts`：`detectBrowserSupport(env)` 純粋関数。入力は `{ userAgent, maxTouchPoints, hasGetUserMedia, hasWebGL, hasPeerConnection }`、出力は `{ ok: true } | { ok: false, reason }`（reason は画面に出す日本語）。判定は「設計の要点」どおり
  - `web/src/app/cameraError.ts`：`describeCameraError(error)` 純粋関数。`DOMException.name` で分類（`NotAllowedError`/`SecurityError` → 拒否：Chrome のアドレスバー左の鍵アイコンから許可し直す案内、`NotFoundError`/`OverconstrainedError` → カメラが無い、`NotReadableError` → 他のアプリが使用中、それ以外 → 不明＋元のメッセージ）。出力は `{ title, howToFix }`
  - `web/src/ui/entryScreens.ts`：4 画面の表示切り替えと文言の差し込み（`textContent` のみ）。`showEntryScreen(kind)` / `hideEntryScreens()`、「はじめる」「もう一度」のクリック登録関数。main.ts には結線しない（T-404）
  - `web/index.html`：4 画面の要素と CSS。タイトルは SPEC 3.1 章の表どおり（名称は `showOverlay.ts` の `SHOW_TITLE` を使う、1 行の説明、「ご利用にあたって」4 項目、イヤホン推奨、「はじめる」）。トップのフォームにある「イヤホン推奨」の行はタイトルへ移す
- 触ってよいファイル：`web/src/app/browserSupport.ts`・`cameraError.ts`・`web/src/ui/entryScreens.ts` とそれぞれの `*.test.ts`、`web/index.html`
- 完成の条件：`npm test -- browserSupport cameraError entryScreens` が通り、`npm run lint && npm run typecheck && npm run build` も通る。テストに iPhone・iPadOS（Macintosh＋タッチ）・Android Chrome・PC Chrome・Edge・Firefox の UA と、DOMException の各 name を含める
- 見た目の条件：T-404 でまとめて確認
- 依存：なし
- 状態：ready

### T-402 glb アバターの読み込み
- 種類：logic
- やること：
  - `web/src/studio/avatarModel.ts`：
    - `AVATAR_MODEL_URL = '/models/avatar.glb'`
    - `isGlb(bytes: ArrayBuffer): boolean`（先頭 4 バイトが `glTF`）
    - `loadAvatarTemplate(fetchFn, parse)`：無ければ `null`、あれば glb をパースし `findRequiredNodes` で検証して返す。パース失敗・ノード不足は理由入りのエラー（「設計の要点」どおり）。`parse` は `GLTFLoader.parseAsync` を注入できる形にしてテストで差し替える
    - `createAvatarFactory(template | null)`：`(options: PlaceholderAvatarOptions) => Group`。template があれば `SkeletonUtils.clone`、無ければ `createPlaceholderAvatar(options)`
  - `web/src/studio/seats.ts`・`scene.ts`：`createStudioScene` の options に `createAvatar?`（省略時は仮モデル）を足し、席のアバターをそれで作る
  - `web/src/studio/index.ts`：export を追加
- 触ってよいファイル：`web/src/studio/avatarModel.ts`・`avatarModel.test.ts`・`seats.ts`・`scene.ts`・`index.ts`・`studio.test.ts`
- 完成の条件：`npm test -- avatarModel studio` が通り、`npm run lint && npm run typecheck && npm run build` も通る。テストに：404 → null／200 だが HTML → null／glb でノード不足 → 不足名入りのエラー／パース失敗 → エラー／clone した 2 体の `Head` が別オブジェクト（片方を回してももう片方が動かない）
- 依存：なし
- 状態：ready

### T-403 「相手が退出しました」の通知
- 種類：logic
- やること：通話中に**相手の退出・切断**で待機に戻ったとき（自分のスキップは除く）だけ、呼び出し側が知れるようにする。`startCall` の options に `onPeerLeft?: () => void` を足す（または `CallState` に戻った理由を持たせる。既存の `callLogic.ts`/`signalingState.ts` の作りに合う方を選び、報告に書く）。通知の文言 `PEER_LEFT_NOTICE = '相手が退出しました'` と表示時間 `PEER_LEFT_NOTICE_MS = 4000` を `callLogic.ts` に定数で置く。画面への表示は T-404
- 触ってよいファイル：`web/src/app/call.ts`・`callLogic.ts`・`callLogic.test.ts`、`web/src/net/signalingState.ts`・`signalingState.test.ts`
- 完成の条件：`npm test -- callLogic signalingState` が通り、`npm run lint && npm run typecheck && npm run build` も通る。テストに：相手の peer-left → 通知あり／自分の skip → 通知なし／司会が退出して guest→host に変わるケース → 通知あり
- 依存：なし
- 状態：ready

### T-404 M4 統合
- 種類：ui
- やること（`web/src/main.ts`）：
  - 起動時に `detectBrowserSupport` → 非対応ならその画面だけ出して終わり
  - glb を `loadAvatarTemplate` で読んでから `createStudioScene({ seated: true, createAvatar })`。プレビュー用の 1 体も同じ factory で作る
  - スタジオの描画を先に始め、タイトルを出す →「はじめる」→ カメラ許可の画面 → `startCamera` → 成功でトラッカー起動・トップへ。失敗は `describeCameraError` でカメラが使えない画面 →「もう一度」でカメラ許可へ。トラッカー（MediaPipe）の初期化失敗は今どおり致命的エラー
  - `onPeerLeft` で `PEER_LEFT_NOTICE` を `#notice` に `PEER_LEFT_NOTICE_MS` だけ出す（録画ありで保存画面に行くときも出してよい）
  - `renderLoop` はカメラ前でも回る（顔ロスト扱い）ようにする
- 触ってよいファイル：`web/src/main.ts`、`web/index.html`（結線に必要な最小限）、`web/public/models/.gitkeep`（新規）
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`npm run dev` を起動し `/` が 200、`/models/avatar.glb` が無い状態で起動してコンソールにエラーが出ない
- 見た目の条件：`/` を 1280px（指示役はカメラ無しで撮れるタイトル画面とカメラが使えない画面まで）。人間が確認：タイトル →「はじめる」→ 許可 → トップ／許可を拒否 → カメラが使えない →（許可し直して）「もう一度」→ トップ／2 ウィンドウで片方を閉じる →「相手が退出しました」が数秒出る
- 依存：T-401、T-402、T-403
- 状態：pending

### T-405 docs 更新
- 種類：logic
- やること：`docs/SPEC.md`（8 章の M4 行と 9 章、7 章の名称・意匠）・`docs/TECH.md`（8.1 章に glb の置き場所・「無い」の判定・原点は座面・単位 m・Y-up）・`docs/wiki/`（`milestones/roadmap.md`・`spec/risks.md`・`tech/avatar-node-contract.md`・`spec/studio-and-avatar.md`・`open-questions.md`・`log.md`）に「決まったこと」と T-401〜T-404 の結果を反映。名称を変えない判断は 2026-12-19 の人間判断として残す
- 触ってよいファイル：`docs/**`
- 完成の条件：`npm run lint` が通る。`grep -rn "M4 で差し替える\|M4（公開準備）で決める" docs` の残りが意図どおり
- 依存：T-404
- 状態：pending
