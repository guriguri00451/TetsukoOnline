# PLAN — M2「ランダムマッチング」

目的：SPEC 8 章 M2「役割希望付きの待機キューで自動的に組まれる。スキップで次へ」。ユーザーフローは SPEC 3 章の 1〜3 と「退出（スキップ）」、マッチングは TECH 5.1・5.2 に従う（ここでは繰り返さない）。M1 の計画は git 履歴（`13d77a2` 時点の PLAN.md）を参照。

- 統合用ブランチ：`orch/m2`（`orch/m1` から作成。`orch/m0`・`orch/m1` は main 未マージのため）
- M2 の流れ：トップ（自分のアバターのプレビュー＋入力フォーム）→「待機」→ マッチ成立で通話 →「スキップ」または相手の退出で自動的に待機へ戻る。待機中の「やめる」でトップへ戻る
- 固定ルーム（`?room=`）は廃止し、待機キューに置き換える（2 タブで「どちらでも」同士にすれば M1 と同じ確認ができる）
- M2 の範囲外：プロフィールの送信とカンペ表示（M3。M2 は入力して手元に持つだけ）、番組進行（M3）、録画（M3.5。M2 は「双方 OK か」を受け取ってデバッグ表示するだけ）
- 移行のしかた：T-201 は新メッセージを**追加**だけして旧メッセージ（`join` 等）を残し、各タスクで typecheck が通る状態を保つ。旧メッセージの削除は T-207 で行う

## 依存関係

```
T-201 ─┬──────────── T-203 ── T-204 ─┐
T-202 ─┘                              ├─ T-207
T-201 ─── T-205 ──────────────────────┤
T-206 ────────────────────────────────┘
```
最初に T-201・T-202・T-206 を並列で振る（触るファイルが重ならない）。

---

### T-201 マッチング用メッセージの追加（shared）
- 種類：logic
- やること：`shared/src/protocol.ts` に追加（既存の `join` / `joined` / `peer-joined` / `room-full` は残す）
  - クライアント→Worker：`queue { preference: 'host' | 'guest' | 'any', isRecordingOk: boolean }`、`leave`（待機をやめる・スキップの両方。今いる待機または相手との組から抜ける）
  - Worker→クライアント：`queued`、`matched { role: 'host' | 'guest', isRecordingAllowed: boolean, iceServers: IceServer[] }`（`isRecordingAllowed` は双方 OK のときだけ true。`iceServers` は `{ urls: string | string[], username?, credential? }`、件数・文字列長に上限の定数）
  - プロフィールはサーバに載せない（TECH 5.4）ので、ここには入れない
- 触ってよいファイル：`shared/**`
- 完成の条件：`npm test -- protocol` と `npm run typecheck` が通る。テスト：新メッセージの正常系、不正な preference・`isRecordingOk` の欠落・iceServers の件数超過・`urls` が空・未知のフィールドが拒否される
- 依存：なし
- 状態：completed

### T-202 マッチングの純粋関数（matchPairs）
- 種類：logic
- やること：`worker/src/matching.ts` に `matchPairs(waiting, nowMs) => Pair[]`（TECH 5.2）
  - 待機者：`{ id, preference, isRecordingOk, enqueuedAtMs, lastPeerId }`（型は worker 内で定義。shared に依存しない）
  - 役割が両立しない組は組まない。点数：司会希望×ゲスト希望 +2、「どちらでも」を含む +1、収録の可否が一致 +2
  - 収録の可否が一致しない組は、どちらかの待機が 10 秒（定数）を超えるまで組まない
  - 直前の相手（`lastPeerId`）とは、どちらかの待機が 10 秒を超えるまで組まない（スキップ直後に同じ相手に戻るのを防ぐ。2 人しかいなくても 10 秒待てば再び組める）
  - 点数の高い組から貪欲に確定する。同点なら待機の長い人を含む組を優先
  - 役割の決定：希望どおり。「どちらでも」は相手の希望の逆、「どちらでも」同士は先に待っていた方が司会
- 触ってよいファイル：`worker/src/matching.ts`、`worker/src/matching.test.ts`
- 完成の条件：`npm test -- matching` と `npm run typecheck` が通る。テスト：司会×ゲストが組まれる、司会×司会は組まない、3 人以上で点数の高い組が選ばれる、収録不一致は 10 秒の境界（9999ms / 10000ms / 10001ms）で切り替わる、直前の相手の除外と 10 秒後の解除、「どちらでも」同士の司会決定、待機 0 人・1 人で空配列
- 依存：なし
- 状態：completed

### T-203 Lobby DO を待機キューに置き換える
- 種類：logic
- やること：
  - 状態遷移は DO から切り離した純粋関数 `worker/src/lobbyState.ts` に置く（接続ごとに「未参加 / 待機中 / 組あり（相手 ID）」と直前の相手を持つ。`queue` / `leave` / 切断 / マッチ確定を受けて、次の状態と送るメッセージの一覧を返す）
  - `lobby.ts`：`queue` で待機へ（`queued` を返す）、待機が変わるたびと、待機者がいる間は 1 秒ごと（定数）に `matchPairs` を回して `matched` を両者に送る。`signal` は組の相手にだけ転送。`leave`・切断で相手に `peer-left`（相手は待機に戻さない。クライアントが `queue` を送り直す）
  - `matched` の `iceServers` は M2 では STUN のみ（`stun:stun.cloudflare.com:3478`）を返す関数 `getIceServers()` 経由にする（T-204 で差し替える）
  - 組あり・待機中の `queue`、未参加の `signal` は `invalid-message`
  - 旧 `join` を受けたら `invalid-message`。`rooms.ts` / `rooms.test.ts` は削除
  - ログは接続数・待機数・組数・マッチ数・エラーだけ（TECH 9.5）
- 触ってよいファイル：`worker/src/**`（`matching.ts` は読むだけ。変更が必要なら質問）
- 完成の条件：`npm test -- lobbyState` と `npm run lint && npm run typecheck && npm test && npm run build` が通る。テスト：queue→queued、マッチで両者に matched（role が逆・isRecordingAllowed）、leave で相手に peer-left・直前の相手が記録される、切断も同様、待機中の leave は誰にも通知しない、不正な順序のメッセージが invalid-message
- 依存：T-201、T-202
- 状態：completed

### T-204 TURN の短命認証情報（Worker）
- 種類：logic
- やること：
  - `worker/src/turn.ts`：Cloudflare TURN の API で短命の認証情報を発行し `iceServers` を返す（TECH 5.1）。有効期限は定数。シークレット（`TURN_KEY_ID`・`TURN_KEY_API_TOKEN`）が無い、または API が失敗したら STUN のみを返し、エラーをログに出す（トークンや応答本文はログに出さない）
  - `lobby.ts` の `getIceServers()` を差し替え。`Env` にシークレットの型を追加
  - `worker/.dev.vars.example` にキー名だけ書いた雛形（値は空）を置く
- 触ってよいファイル：`worker/src/turn.ts`、`worker/src/turn.test.ts`、`worker/src/lobby.ts`、`worker/src/index.ts`、`worker/.dev.vars.example`
- 完成の条件：`npm test -- turn` と `npm run lint && npm run typecheck && npm run build` が通る。テスト（fetch はモック）：正常応答から iceServers を作る、シークレット欠如で STUN のみ・fetch を呼ばない、API の 4xx/5xx・不正な JSON・タイムアウトで STUN のみ
- 依存：T-203
- 状態：completed

### T-205 クライアントの通話フローを待機キューに置き換える
- 種類：logic
- やること：
  - `web/src/net/signaling.ts`：接続後に `join` ではなく `queue` を送る。`requeue()`（`queue` を送り直す）と `leave()` を追加
  - `web/src/net/signalingState.ts`：`matched` で役割が決まり、host はその場で offer を出す（`peer-joined` を待たない）。`peer-left` で初期状態に戻る
  - `web/src/net/peer.ts`：`matched` の `iceServers` で `RTCPeerConnection` を作る（相手ごとに作り直す）
  - `web/src/app/call*.ts`：`room` の代わりに `{ preference, isRecordingOk }` を受け取る。`skip()`（`leave` → 相手を外す → `queue` を送り直す）と `stop()`（`leave` して待機をやめる）を公開。相手の `peer-left`・接続 `failed` でも相手を外して自動で `queue` を送り直す。状態（待機中 / 通話中）と `isRecordingAllowed` をコールバックで通知
  - 判断ロジックは純粋関数（`callLogic.ts` など）に置いてテストする
- 触ってよいファイル：`web/src/net/**`、`web/src/app/call*.ts`
- 完成の条件：`npm test -- signalingState callLogic` と `npm run lint && npm run typecheck` が通る。テスト：host は matched で offer・guest は offer 受信で answer、skip で leave→queue の順に送る、peer-left と failed で自動 queue、stop の後は queue を送らない、matched の iceServers が peer に渡る
- 依存：T-201
- 状態：completed

### T-206 トップ画面と待機画面
- 種類：ui
- やること：
  - `web/src/ui/lobbyForm.ts`：入力の検証を純粋関数で（役割 `host`/`guest`/`any`、収録 OK/NG、ゲスト用プロフィール：呼び名 必須 1〜20 文字・肩書き 0〜20 文字・紹介してほしいこと 0〜60 文字。上限は名前付き定数で仮値。前後の空白は除く）
  - `web/src/ui/lobbyScreen.ts`：DOM（フォームはプレビューの上に重ねる。「待機する」ボタン）、待機表示（「相手を探しています…」と「やめる」）、通話中の「スキップ」ボタン、の 3 状態を切り替える関数。表示は `textContent` のみ（`innerHTML` 禁止）。「イヤホン推奨」の注意を 1 行出す（TECH 7 章）
  - `web/index.html` に必要な要素とスタイルを追加（既存の要素は消さない）
  - この時点では main.ts に結線しない（T-207）
- 触ってよいファイル：`web/src/ui/lobby*.ts`、`web/index.html`
- 完成の条件：`npm test -- lobbyForm` と `npm run lint && npm run typecheck` が通る。テスト：呼び名が空・空白だけ・21 文字で拒否、20 文字で通る、紹介 61 文字で拒否、肩書きと紹介は省略可、役割・収録の未選択で拒否
- 見た目の条件：T-207 でまとめて確認
- 依存：なし
- 状態：completed

### T-207 M2 統合（トップ → 待機 → マッチ → スキップ）
- 種類：ui
- やること：
  - `web/src/main.ts`：起動時はトップ（M0 と同じ 1 体のプレビュー＋フォーム）。「待機する」でマイクを取得して T-205 の通話を開始し、2 席のステージに切り替える。スキップ・相手の退出で相手の席を空けて待機表示、「やめる」でトップのプレビューへ戻る
  - プロフィールは検証済みの値を手元に保持するだけ（送信は M3）
  - デバッグ表示に 待機中/通話中・`isRecordingAllowed` を追加
  - 旧メッセージ（`join` / `joined` / `peer-joined` / `room-full`）と `?room=` の処理を shared・web から削除
  - SPEC 8 章・TECH 5 章に「固定ルームの廃止」「直前の相手の除外」を反映
- 触ってよいファイル：`web/src/main.ts`、`web/index.html`、`web/src/app/**`、`web/src/ui/**`、`web/src/studio/**`（ステージ切り替えに必要な最小限）、`web/src/net/**`（旧 join フローの削除のみ）、`shared/src/protocol*.ts`・`worker/src/lobby.ts`（旧メッセージ `join`/`joined`/`peer-joined`/`room-full` の削除のみ）、`docs/SPEC.md`、`docs/TECH.md`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`npm run dev:worker` と `npm run dev` を起動し `/ws` が 101 を返す
- 見た目の条件：同じ PC の Chrome で 1280px。人間が確認：
  1. 2 タブで「どちらでも」→ 自動で組まれ、M1 と同じく顔・口・声が届く
  2. 片方がスキップ → 両方とも待機に戻り、10 秒以内は同じ相手と組まれず、10 秒過ぎると再び組まれる
  3. 3 タブ（司会希望・司会希望・ゲスト希望）→ 司会希望同士は組まれない
  4. 待機中に「やめる」→ トップへ戻る。タブを閉じると相手は待機に戻る
  5. 呼び名が空だと「待機する」が押せない（理由が表示される）
- 依存：T-203、T-204、T-205、T-206
- 状態：needs-human-review

---

## 承認で決まったこと（2026-12-14）
1. `orch/m2` は `orch/m1` から切る
2. TURN は M2 に入れる（T-204）。キー発行と `.dev.vars`・`wrangler secret put` の設定は人間
3. 固定ルーム（`?room=`）は廃止
4. 直前の相手とは 10 秒経つまで組まない
5. 収録の可否が一致しない組は 10 秒待つまで組まない
6. ~~プロフィールの文字数~~（下の仕様変更で廃止）

## 仕様変更（2026-12-14、T-207 の確認中）
- 司会の名前は「徹子」で固定。トップの入力欄（呼び名・肩書き・紹介・収録 OK/NG）はすべて廃止し、「徹子（司会）で待機」「ゲストで待機」の 2 ボタンだけにする
- 「どちらでも」を廃止。選んだ役割のまま、逆の役割の人と先着順で組む（点数付けと収録一致の判定は削除。直前の相手の 10 秒除外は維持）。相手がいなければ待ち続ける
- `queue` は `{ role }` のみ、`matched` から `isRecordingAllowed` を削除。録画の同意は M3.5 で録画前に取る
- T-207 の確認手順は 1 を「司会とゲストで 1 タブずつ」、3 を「司会・司会・ゲスト → 司会同士は組まれない」、5 を「不要（入力欄なし）」に読み替える
