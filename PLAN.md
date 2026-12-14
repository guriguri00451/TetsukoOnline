# PLAN — M1「固定ルームで P2P」

目的：SPEC 8 章 M1「2 つのブラウザで相手の顔付きアバターがスタジオに表示され、会話できる」。設計は TECH.md 4・5・8・9.2 章に従う（ここでは繰り返さない）。M0 の計画は git 履歴（`55b7578` 時点の PLAN.md）を参照。

- 統合用ブランチ：`orch/m1`（`orch/m0` から作成。`orch/m0` は main 未マージのため）
- 固定ルーム：`/?room=<名前>` で入る。同じ名前で先に入った人が司会（offer 側）、2 人目がゲスト、3 人目は「満室」エラー。`room` が無いときは M0 と同じローカル表示のみ
- M1 の範囲外：ランダムマッチング・役割希望・収録可否（M2）、番組演出（M3）、本番デプロイと CI（人間が別途）、TURN（「承認時に決めてほしいこと」2）
- テスト：`vitest`。WebSocket・WebRTC・DO の実接続は自動テストしないので、メッセージ検証・ルームの席割り・シグナリングの状態遷移・姿勢の符号化/遅延を純粋関数に切り出してテストし、2 タブでの通話は人間が確認（needs-human-review）

## 依存関係

```
T-101 ─┬─ T-102 ─┐
       ├─ T-103 ─┼─ T-106
       └─ T-104 ─┤
T-105 ───────────┘
```
T-102〜T-105 は触るファイルが重ならないので並列可（ワーカーは最大 3 体なので T-105 → T-102〜T-104 の順に空きへ入れる）。

---

### T-101 通信メッセージの型と検証（shared）
- 種類：logic
- やること：
  - `shared/src/protocol.ts` に zod スキーマと型を置く
    - WebSocket（クライアント→Worker）：`join { room }`、`signal { payload: { sdp } | { candidate } }`
    - WebSocket（Worker→クライアント）：`joined { role: 'host' | 'guest' }`、`peer-joined`、`signal { payload }`、`peer-left`、`error { code: 'room-full' | 'invalid-message' }`
    - DataChannel：`pose { neck: [x,y,z,w], head: [x,y,z,w], translation: [x,y,z], jawOpen, mouthPucker, mouthSmile, sentAt }`、`face:lost { sentAt }`（TECH 5.4。M1 で使う 2 種のみ。他は M3 以降）
  - パース関数 `parseClientMessage` / `parseServerMessage` / `parsePeerMessage`（文字列 → 検証済みオブジェクト、不正なら理由付きの結果を返す。例外は投げない）
  - 制約：`room` は 1〜32 文字の `[a-z0-9-]`、表情は [0,1]、クォータニオン・座標は有限値、SDP は長さ上限（名前付き定数）
  - `shared/package.json` に `zod` を追加し、`web` から `@tetsuko/shared` で import できるようにする
- 触ってよいファイル：`shared/**`、`web/package.json`（依存追加のみ）、`package-lock.json`
- 完成の条件：`npm test -- protocol` と `npm run typecheck` が通る。テスト：各メッセージの正常系、未知の type・欠けたフィールド・範囲外の数値・不正な room 名・長すぎる SDP・JSON でない文字列がすべて拒否される
- 依存：なし
- 状態：completed

### T-102 Worker と Lobby DO（固定ルームの中継）
- 種類：logic
- やること：
  - `worker/` を npm workspace に追加。`wrangler.jsonc`（TECH 9.1：Worker `tetsuko-online`、`/ws` を DO `Lobby` へ、それ以外は static assets `web/dist`、`migrations` は `new_sqlite_classes`）。依存は `wrangler`・`@cloudflare/workers-types` を worker の devDependencies に
  - `Lobby` DO：普通の `accept()`（ハイバネーションなし。TECH 5.1）。受信メッセージは T-101 のパース関数で必ず検証し、不正なら `error` を返す。`signal` は同じルームの相手にそのまま転送。切断時は相手に `peer-left`
  - ルームの席割りは DO から切り離した純粋関数 `worker/src/rooms.ts`（`joinRoom` / `leaveRoom`：空なら host、host がいれば guest、2 人なら room-full。host が抜けたら残った guest は次の相手が来たときに host になる）
  - ログは接続数・ルーム数・エラーだけ（ルーム名・IP は出さない。TECH 9.5）
  - ルート `package.json` に `dev:worker`（`wrangler dev`）を追加し、`typecheck` が worker も通るようにする。`web/vite.config.ts` に `/ws` を wrangler（`localhost:8787`）へ流す proxy を追加
  - `CLAUDE.md` のコマンド欄に `npm run dev:worker` を 1 行追加
- 触ってよいファイル：`worker/**`、ルート `package.json`、`package-lock.json`、`web/vite.config.ts`、`CLAUDE.md`、`eslint.config.js`・`tsconfig.base.json`（worker を対象に含める最小限）
- 完成の条件：`npm test -- rooms` と `npm run lint && npm run typecheck && npm run build` が通る。テスト：1 人目 host・2 人目 guest・3 人目 room-full、host 退出後の再入室、別ルーム同士は干渉しない
- 依存：T-101
- 状態：completed

### T-103 シグナリングと PeerConnection（web/net）
- 種類：logic
- やること：
  - `web/src/net/signaling.ts`：WebSocket ラッパ。`join` を送り、受信は T-101 で検証してから型付きイベントで渡す。切断・エラーはコールバック（再接続はしない）
  - `web/src/net/peer.ts`：`RTCPeerConnection` のラッパ（TECH 5.3・3.4）
    - host が offer を出す。映像 1（`canvas.captureStream(30)`、`maxBitrate` 1Mbps・`contentHint = "detail"`。値は名前付き定数）、音声 1（`echoCancellation` / `noiseSuppression` 有効）、DataChannel 1（reliable・ordered）
    - remote description が入る前に届いた ICE candidate はキューに貯めて後で適用する
    - `connectionState` が `failed` になったらコールバック（ICE restart はしない）
    - iceServers は M1 では STUN のみ（`stun:stun.cloudflare.com:3478`、定数）
  - 状態遷移（どの受信で何を送る／適用するか）は純粋関数 `web/src/net/signalingState.ts` に切り出してテスト
- 触ってよいファイル：`web/src/net/**`
- 完成の条件：`npm test -- signalingState` と `npm run typecheck` が通る。テスト：host は `peer-joined` で offer、guest は offer 受信で answer、description 前の candidate はキュー→適用、`peer-left` で初期状態に戻る
- 依存：T-101
- 状態：completed

### T-104 姿勢・表情の送受信（DataChannel の中身）
- 種類：logic
- やること：
  - `web/src/app/remotePose.ts`：
    - `encodePose(target: HeadTarget, expression, nowMs)` → `pose` メッセージ、`decodePose(message)` → `HeadTarget` + `ExpressionWeights`
    - 送信の間引き：30Hz を上限にする `shouldSendPose(lastSentMs, nowMs)`（定数）
    - 受信側の遅延適用 `PoseDelayBuffer`（TECH 4 章：受け取った姿勢を固定時間遅らせて取り出す。デフォルト 100ms・`?poseDelay=<ms>` で上書き、不正値は warn してデフォルト。0 なら最新をそのまま返す）
    - `face:lost` を受けたら rest 目標・表情 0 に戻す関数
  - 受信側の補間は M0 の `stepTowardTarget` / `stepExpression` をそのまま使う（新しく作らない）
- 触ってよいファイル：`web/src/app/remotePose.ts`、`web/src/app/remotePose.test.ts`
- 完成の条件：`npm test -- remotePose` と `npm run typecheck` が通る。テスト：encode→decode で値が一致、30Hz 間引きの境界、遅延バッファが 100ms 前の値を返す・古い値を捨てる・空なら null、`poseDelay` の不正値
- 依存：T-101
- 状態：completed

### T-105 2 人座れるスタジオ
- 種類：ui
- やること：
  - `web/src/studio/` の仮スタジオに `SeatHost` / `SeatGuest` の空ノード（TECH 8.1）を置き、ノード名で探す `findSeatNodes(root)`（足りなければ不足ノード名入りのエラー。`findRequiredNodes` と同じ流儀）
  - アバター 2 体をそれぞれの席に置き、カメラは 2 人が収まる引き 1 カット（カメラワークは M3）。司会とゲストで胴体の色を変える（衣装の代わり）
  - 相手用の顔メッシュ：`<video>` から作る `VideoTexture`（`SRGBColorSpace`）を `createFaceMesh` に渡せるようにする（既存の `CanvasTexture` 経路は壊さない）
- 触ってよいファイル：`web/src/studio/**`
- 完成の条件：`npm test -- studio` と `npm run typecheck` が通る。テスト：スタジオに 2 席がある／欠けたときのエラーメッセージ、2 体のアバターがそれぞれ 3 ノードを持つ
- 見た目の条件：T-106 でまとめて確認
- 依存：なし
- 状態：completed（見た目は T-106 で確認）

### T-106 M1 統合（2 タブで相手が見えて話せる）
- 種類：ui
- やること：`web/src/main.ts` でつなぐ
  - `?room=` があればカメラ＋マイクを取得し、シグナリング → `joined` の役割で自分の席を決める。自分のアバターは M0 どおり `CanvasTexture`、相手のアバターは受信映像の `VideoTexture`
  - 受信音声は `<audio>`（ミュートしない）に付けて再生する（TECH 6.2 の注意）
  - 自分の姿勢・表情を DataChannel で送り（T-104）、相手の分は遅延バッファ → 補間で相手のアバターに反映。顔ロスト時は `face:lost` を送る
  - 相手が抜けた・接続が `failed` になったら、相手のアバターを rest に戻して映像を外し、「相手が退出しました」と表示（再入室を待つ）。`room-full` はエラー表示
  - デバッグ表示に 役割・接続状態・`getStats()` の `roundTripTime` と `jitterBufferDelay`（TECH 10 章）を追加
  - 処理が `main.ts` に溜まりすぎないよう、通話まわりは `web/src/app/call.ts` などに分ける
- 触ってよいファイル：`web/src/main.ts`、`web/index.html`、`web/src/app/call*.ts`、`web/src/ui/**`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`npm run dev:worker` と `npm run dev` を起動し、`/ws` が 101（WebSocket upgrade）を返す
- 見た目の条件：同じ PC の Chrome 2 タブで `/?room=test` を 1280px で開く（ハウリング防止に片方のタブをミュートかイヤホン）。人間が確認：「相手のアバターに相手の顔が貼られる・頭の向きと口が動く・声が聞こえる・片方を閉じると退出表示・3 タブ目は満室」。`room` なしの `/` が M0 どおり動くこと
- 依存：T-102、T-103、T-104、T-105
- 状態：needs-human-review

---

## 承認時に決めてほしいこと
1. 統合用ブランチ `orch/m1` を `orch/m0` から切ってよいか（`orch/m0` を先に main へ入れるなら、main から切る）
2. TURN：M1 は STUN のみ（同じ PC・同じ LAN なら足りる）にして、Cloudflare TURN の発行（TECH 5.1・ダッシュボードでのキー発行が必要）は M2 に回す案でよいか
3. 固定ルームの仕様（`/?room=<名前>`・先着が司会・3 人目は満室・`room` なしは M0 表示）でよいか
4. 依存追加：`zod`（shared）、`wrangler`・`@cloudflare/workers-types`（worker の devDependencies）。プロジェクト内の追加のみで、グローバルには入れない
