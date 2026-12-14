# PLAN — M3「番組演出」

目的：SPEC 8 章 M3「5 分 3 コーナーの進行、OP のカンペ紹介、お題カード、自動カメラ、エンディング」。進行は SPEC 6〜6.2・TECH 5.4・6 章・7 章（BGM はローカル再生）に従う（ここでは繰り返さない）。M2 の計画は git 履歴（`87f5f79` 時点の PLAN.md）を参照。

- 統合用ブランチ：`orch/m3`（`main` の `87f5f79` から作成。M2 は main にマージ済み）
- M3 の流れ：マッチ → DataChannel が開いたら、ゲストはプロフィールを送り、司会は番組の時計を開始 → OP（タイトル・OP BGM・司会にだけカンペ）→ ごあいさつ → アイキャッチ → お題トーク（お題カード。司会は 1 回だけ引き直し可）→ アイキャッチ → 締め → エンディング → 両者とも `leave` してトップへ。途中のスキップ・相手の退出は M2 と同じく待機へ（番組は破棄）
- M3 の範囲外：録画・「収録中」表示・同意（M3.5）、本番の曲・お題リスト（人間が用意。M3 は仮）

## 決まったこと（2026-12-14、計画時の質問への回答）
1. **ゲストの入力欄を戻す**（M2 の仕様変更で消えたのは意図外）。「ゲストで待機」のときだけ 呼び名（必須 1〜20 字）・肩書き（0〜20）・紹介してほしいこと（0〜60）を入力。司会（徹子）は入力なし。収録 OK/NG は戻さない（M3.5 でその場で確認）
2. プロフィールはサーバに載せず、マッチ後に DataChannel（`guest:profile`）でゲスト→司会へ送り、司会の画面にだけカンペとして出す
3. お題リストは人間が用意する。それまでは 3 件のダミーで進める
4. 仮の OP BGM・アイキャッチ・ED ジングルは Node スクリプトで合成した WAV を置き、`media.json` で指定する（差し替えはファイルと JSON だけ）。MP3 も検討したが、頭の無音・長さの丸め・`ffmpeg` への依存を避けて WAV にした（合計 1.3MB 程度）
5. エンディングが終わったら両者ともトップへ戻る（待機には戻らない）

## 依存関係

```
T-301 ─────────────────────┐
T-302 ─────────────────────┼─ T-309 ─┐
T-303 ─────────────────────┤         │
T-304 ─────────────────────┘         ├─ T-310
T-305 ───────────────────────────────┤
T-306 ───────────────────────────────┤
T-307 ── T-308 ──────────────────────┘
```
T-301〜T-307 は触るファイルが重ならない。並列は 3 体までなので、T-301・T-302・T-307 → T-303・T-304・T-305 → T-306・T-308 → T-309 → T-310 の順に振る。

---

### T-301 DataChannel の番組用メッセージ（shared）
- 種類：logic
- やること：`shared/src/protocol.ts` の `peerMessageSchema` に追加（TECH 5.4 の表）
  - `show:segment { index: 0 以上の整数, remainingMs: 0 以上の有限数, sentAt }`（司会→ゲスト）
  - `show:topic { topicId: 1〜64 文字の文字列, sentAt }`（司会→ゲスト。お題本文は送らず ID だけ。両者が同じ topics.json を持つ）
  - `camera { cut: 'wide' | 'host' | 'guest', sentAt }`（司会→ゲスト）
  - `guest:profile { name, title, intro }`（ゲスト→司会）。長さ上限は名前付き定数 `GUEST_NAME_MAX_LENGTH = 20`・`GUEST_TITLE_MAX_LENGTH = 20`・`GUEST_INTRO_MAX_LENGTH = 60`（文字数はサロゲートペアを 1 文字と数える。`name` は 1 文字以上）を shared から export し、web の入力検証（T-307）も同じ定数を使う
  - 向きのチェックは受信側（T-309）でやる。スキーマは向きを問わない
- 触ってよいファイル：`shared/**`
- 完成の条件：`npm test -- protocol` と `npm run typecheck` が通る。テスト：4 種の正常系、`index` が負・小数、`remainingMs` が負・Infinity、未知の `cut`、`topicId` 空・65 文字、`name` 空・21 文字（絵文字 20 個は通る）、`intro` 61 文字、未知フィールドで拒否
- 依存：なし
- 状態：completed

### T-302 番組の構成表と時計（純粋関数）
- 種類：logic
- やること：
  - `web/src/show/timeline.ts`：SPEC 6.1 の表をデータにした構成表（`{ kind: 'opening' | 'greeting' | 'eyecatch' | 'topic' | 'closing' | 'ending', durationMs, label }` の配列。秒数は表のとおり、合計 300 000ms）。秒数を変えるのはこの配列だけで済むようにする
  - `web/src/show/showClock.ts`：
    - `segmentAt(timeline, elapsedMs) => { index, remainingMs } | 'finished'`（境界ちょうどは次のパート）
    - 司会用：`HostShowClock`（開始時刻を持ち、`tick(nowMs)` でパートが変わったときだけ「送るべき show:segment」を返す。開始直後の 1 回目は必ず返す）
    - ゲスト用：`GuestShowClock`（受けた `index`・`remainingMs` と受信時刻から、自分の時計で現在のパートと残りを出す。`remainingMs` が 0 になっても次の `show:segment` が来るまでは同じパートのまま 0 表示。最後のパートが 0 になったら `'finished'`）
    - 番組全体の残り時間（画面表示用）も両方から取れるようにする
- 触ってよいファイル：`web/src/show/timeline*.ts`、`web/src/show/showClock*.ts`
- 完成の条件：`npm test -- timeline showClock` と `npm run lint && npm run typecheck` が通る。テスト：構成表の合計 300 000ms と順序、境界（0 / 24 999 / 25 000 / 299 999 / 300 000ms）、司会はパートが変わったときだけ返す、ゲストは受信から時間が進むと残りが減る・0 で止まる・最後で finished
- 依存：なし
- 状態：completed

### T-303 お題リスト（読み込みと抽選）
- 種類：logic
- やること：
  - `web/public/topics.json`：`{ "topics": [{ "id": "...", "text": "..." }] }`。ダミー 3 件（`dummy-1` など。本文に「仮」と分かる文言）。人間があとで差し替える
  - `web/src/show/topics.ts`：zod で検証する `parseTopics(json)`（空配列・id 重複・id 64 字超・text 空/100 字超を拒否）、`loadTopics(fetchFn)`（`/topics.json` を取る。失敗は理由付きのエラー）、`pickTopic(topics, random, excludeId?)`（引き直しは前と違うものを選ぶ。1 件しかなければ同じものを返す）、`findTopic(topics, id)`、引き直しの残り回数を持つ小さな状態（`REDRAW_LIMIT = 1`、仮）
- 触ってよいファイル：`web/public/topics.json`、`web/src/show/topics*.ts`
- 完成の条件：`npm test -- topics` と `npm run lint && npm run typecheck` が通る（`random` は引数で注入してテストする）。テスト：上記の拒否ケース、引き直しで前と違う、1 件のとき、引き直し回数の上限、未知の id で null、fetch 失敗・不正 JSON でエラー
- 依存：なし
- 状態：completed

### T-304 自動カメラの判断（純粋関数）と音量の取得
- 種類：logic
- やること：
  - `web/src/show/cameraDirector.ts`：`CameraDirector`（`update({ hostLevel, guestLevel, nowMs }) => cut | null`。カットが変わるときだけ返す）。TECH 6.2：片方が 0.8 秒以上優勢なら寄り（`host` / `guest`）、同程度・両方無音が続いたら `wide`、1 カットは最低 3 秒保持。「優勢」「無音」のしきい値は名前付き定数（仮値）。初期は `wide`
  - `web/src/show/audioLevel.ts`：`computeRms(samples: Float32Array)`（純粋関数）と、`AnalyserNode` から RMS を読む小さなクラス（`MediaStream` と `AudioContext` を受け取る。DOM/Web Audio 部分はテスト対象外）
- 触ってよいファイル：`web/src/show/cameraDirector*.ts`、`web/src/show/audioLevel*.ts`
- 完成の条件：`npm test -- cameraDirector audioLevel` と `npm run lint && npm run typecheck` が通る。テスト：0.8 秒の境界（799 / 800ms）で寄る、3 秒未満は切り替えない（2 999 / 3 000ms）、同程度・無音が続くと wide、短い割り込みでは切り替わらない、computeRms（無音 0・既知の波形）
- 依存：なし
- 状態：dispatched（ctx_9579e8491420。ネットワーク断から再開依頼）

### T-305 スタジオのカメラノードとカット切り替え
- 種類：logic
- やること：
  - 仮スタジオに `CamWide` / `CamHost` / `CamGuest` の空ノードを置く（TECH 8.1。`CamWide` は今の `WIDE_SHOT` と同じ位置・向き。`CamHost` / `CamGuest` はそれぞれの顔の寄り）。ノードは名前で探す（`findRequiredNodes` / `findSeatNodes` と同じく、不足はまとめてエラー）
  - `StudioScene` に `setCameraCut(cut: 'wide' | 'host' | 'guest')` を追加。ノードのワールド位置・向きをカメラにコピーする（テレビのカットなので補間しない）。`setSeatsVisible(false)` のトップのプレビューは従来どおり
- 触ってよいファイル：`web/src/studio/**`
- 完成の条件：`npm test -- studio` と `npm run lint && npm run typecheck` が通る。テスト：3 ノードが存在する、欠けたらエラー、`setCameraCut` でカメラの位置がノードのワールド位置になる、`CamHost` から司会の FaceAnchor が視野の中央付近に入る（投影して x,y が ±0.3 以内）
- 依存：なし
- 状態：completed

### T-306 仮の BGM・ジングルと再生
- 種類：logic
- やること：
  - `scripts/generate-placeholder-audio.mjs`：依存なしの Node スクリプトで、単純な音階の WAV（モノラル 16kHz 16bit）を `web/public/audio/` に生成。`op.wav`（25 秒、OP の尺）・`eyecatch.wav`（5 秒）・`ending.wav`（10 秒）。乱数を使わず、何度実行しても同じバイト列になること。生成した WAV もコミットする。ルートの `package.json` に `"generate:audio"` を追加
  - `web/public/media.json`：`{ "opening": "/audio/op.wav", "eyecatch": "/audio/eyecatch.wav", "ending": "/audio/ending.wav" }`（SPEC 6.2「コードに直接書かない」の実体）
  - `web/src/show/media.ts`：`parseMediaConfig`（zod。キー 3 つ、値は `/` 始まりの相対パスのみ。`http:` などの外部 URL は拒否）、`MediaPlayer`（`AudioContext` を受け取り、`load()` でデコード、`play(key)` で前の音を止めてから再生、`stopAll()`。読み込み失敗は `console.warn` して無音で続ける＝番組は止めない）
- 触ってよいファイル：`scripts/generate-placeholder-audio.mjs`、`web/public/audio/**`、`web/public/media.json`、`web/src/show/media*.ts`、ルート `package.json` の `scripts` のみ
- 完成の条件：`npm run generate:audio` で 3 ファイルができ、長さが 25 / 5 / 10 秒（ヘッダから計算して確認）。2 回実行してもファイルのハッシュが変わらない。`npm test -- media` と `npm run lint && npm run typecheck` が通る。テスト：config の正常系・キー欠け・外部 URL 拒否。`package-lock.json` に差分が出ないこと
- 依存：なし
- 状態：dispatched（ctx_4cc58c5bc316）

### T-307 ゲストのプロフィール入力を戻す
- 種類：ui
- やること：
  - `web/src/ui/lobbyForm.ts` を戻す（`git show 833d56c:web/src/ui/lobbyForm.ts` を元に、役割 `any` と収録可否を除いた形）。`validateGuestProfile({ name, title, intro }) => { ok, value } | { ok: false, errors }`（前後の空白を除く。上限は shared の `GUEST_*_MAX_LENGTH`。T-301 と並行なので、**T-301 がマージされるまでは同名のローカル定数で書き、T-301 マージ後に shared の import に差し替える**＝指示役がマージ時に判断）
  - `web/index.html`・`web/src/ui/lobbyScreen.ts`：トップに 3 つの入力欄（「ゲストで待機」用であることが分かる見出し）。「ゲストで待機」は検証が通らないと押せず、理由を表示。「徹子（司会）で待機」は入力欄に関係なく押せる。表示は `textContent` のみ
  - `web/src/main.ts`：ゲストで待機したとき、検証済みのプロフィールをセッションに保持するだけ（送信は T-310）
- 触ってよいファイル：`web/src/ui/lobbyForm*.ts`、`web/src/ui/lobbyScreen*.ts`、`web/index.html`、`web/src/main.ts`（submit の処理のみ）
- 完成の条件：`npm test -- lobbyForm lobbyScreen` と `npm run lint && npm run typecheck && npm run build` が通る。テスト：呼び名が空・空白だけ・21 文字で拒否、20 文字で通る、紹介 61 文字で拒否、肩書きと紹介は省略可、前後の空白が除かれる
- 見た目の条件：`/` を 1280px で、入力欄・2 つのボタン・エラー表示がプレビューの上に収まり重ならない（指示役がスクショ）
- 依存：なし
- 状態：needs-human-review（見た目：/ を 1280px。プレビューとの重なりはカメラ無しで未確認）

### T-308 番組のオーバーレイ表示
- 種類：ui
- やること：`web/src/ui/showOverlay.ts` と `web/index.html` に、通話中だけ出す番組用の表示を追加（関数で状態を受けて出し分ける。結線は T-310）
  - 番組全体の残り時間（`m:ss`）と今のパート名
  - OP：タイトル（仮の番組名は定数 1 か所）。**司会にだけ**カンペ（「本日のゲストは、{肩書き}の{呼び名}さん。{紹介してほしいこと}」の形。空欄の項目は文から省く。未受信なら「ゲスト情報を受信中…」）
  - アイキャッチ：番組ロゴ（仮。テキストで可）を全面に
  - お題トーク：お題カード。**司会にだけ**「お題を引き直す」ボタン（残り回数 0 で無効）
  - エンディング：「ご出演ありがとうございました」
  - 表示は `textContent` のみ（相手から来たプロフィールを出すため。`innerHTML` 禁止）。カンペの文を作る部分・`m:ss` の整形は純粋関数にしてテスト
- 触ってよいファイル：`web/src/ui/showOverlay*.ts`、`web/index.html`
- 完成の条件：`npm test -- showOverlay` と `npm run lint && npm run typecheck && npm run build` が通る。テスト：`m:ss`（0 / 59 999 / 60 000 / 300 000ms）、カンペ文（全項目・肩書き無し・紹介無し・呼び名だけ）
- 見た目の条件：T-310 でまとめて確認
- 依存：T-307（`index.html` が重なるため）
- 状態：dispatched（ctx_71f97763bee4）

### T-309 番組進行の制御（純粋な状態機械）
- 種類：logic
- やること：`web/src/show/showController.ts` に `transitionShow(state, event) => { state, effects }`
  - 状態：役割、時計（T-302）、今のパート、お題 ID と引き直し残り（T-303）、カット、ゲストのプロフィール、終了済みか
  - イベント：`start`（DataChannel が開いた）、`tick(nowMs)`、`peer-message`（T-301 の 4 種）、`redraw`（司会のボタン）、`levels`（T-304 の音量）、`reset`（スキップ・相手退出）
  - 効果：`send(PeerMessage)`、`play-media(key)` / `stop-media`、`set-camera(cut)`、`finished`（エンディングが終わった）
  - 司会：時計を回し、パートが変わったら `show:segment` を送る。お題トークに入るときお題を引いて `show:topic` を送る。カメラは `CameraDirector` の結果を `set-camera` と `camera` 送信の両方に。`guest:profile` を受けて保持（司会以外からの `show:*`・`camera` は無視）
  - ゲスト：開始時に `guest:profile` を送る。`show:segment`・`show:topic`・`camera` に従う。`levels` は無視
  - 両者：OP・アイキャッチ・エンディングの開始で `play-media`。`reset` で `stop-media` して初期状態
  - 向きが違うメッセージ（ゲストが受けた `guest:profile`、司会が受けた `show:segment` 等）は無視し、効果を出さない
- 触ってよいファイル：`web/src/show/showController*.ts`（T-301〜T-304 の成果は読むだけ。変更が必要なら質問）
- 完成の条件：`npm test -- showController` と `npm run lint && npm run typecheck` が通る。テスト：司会の開始で show:segment(0) と play-media(opening)、パートが変わるたびに 1 回だけ送る、お題トーク開始で show:topic、引き直しは 1 回だけ、ゲストは開始で guest:profile を送り受信に従う、向き違いを無視、最後のパートが終わると両者 finished、reset で stop-media
- 依存：T-301、T-302、T-303、T-304
- 状態：pending

### T-310 M3 統合（マッチ → 番組 5 分 → トップ）
- 種類：ui
- やること：
  - `web/src/net/peer.ts`：DataChannel が開いたときのコールバック `onChannelOpen` を後方互換で追加
  - `web/src/app/call.ts`：番組用の PeerMessage（T-301）を呼び出し側へ渡すコールバックと、PeerMessage を送る関数、相手の音声 `MediaStream` を取る手段を公開
  - `web/src/main.ts`：「待機」のクリックで `AudioContext` を作る（自動再生の制約のため）。`media.json`・`topics.json` を読む（失敗はエラー表示）。チャネルが開いたら `showController` を開始し、`requestAnimationFrame` のループで `tick`、司会は自分のマイクと相手の音声の音量を `levels` で渡す。効果を `MediaPlayer`・`setCameraCut`・`showOverlay`・送信へつなぐ。`finished` で両者とも `stop()` してトップへ。スキップ・相手退出で `reset` してカメラを `wide` に
  - デバッグ表示に 今のパート・カット を追加
  - `docs/SPEC.md`（3 章・6.2 章・9 章：ゲスト入力の復活、カンペの中身）・`docs/TECH.md`（5.4 の表に `guest:profile`、6 章に実装の要点）と `docs/wiki/` の該当ページを更新
- 触ってよいファイル：`web/src/main.ts`、`web/src/app/**`、`web/src/net/peer.ts`（`onChannelOpen` の追加のみ）、`web/src/ui/**`、`web/index.html`、`docs/SPEC.md`、`docs/TECH.md`、`docs/wiki/**`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`npm run dev:worker` と `npm run dev` を起動し `/ws` が 101、`/media.json`・`/topics.json`・`/audio/op.wav` が 200
- 見た目の条件：同じ PC の Chrome で 1280px。人間が確認（確認しやすいよう、URL に `?showSpeed=10` を付けると時計が 10 倍速になる開発用の設定を入れる）：
  1. 司会とゲストで 1 タブずつ → OP でタイトルと OP BGM、司会の画面にだけゲストの入力どおりのカンペ
  2. ごあいさつ → アイキャッチ（ジングル・ロゴ）→ お題カードが両方に同じものが出る。司会が 1 回だけ引き直せ、ゲスト側も変わる
  3. 片方が話し続けるとその人の寄り、両方黙ると引きに、両方の画面で同じカットになる
  4. 残り時間が両方でほぼ同じ（1 秒程度のずれは可）。5 分（10 倍速なら 30 秒）でエンディング → 両方ともトップへ戻る
  5. 番組の途中でスキップ → 両方とも番組表示が消え、BGM が止まり、待機に戻る
- 依存：T-305、T-306、T-308、T-309
- 状態：pending
