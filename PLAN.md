# PLAN — M3.5「収録」

目的：SPEC 8 章 M3.5「双方 OK のときだけ録画でき、WebM をダウンロードして YouTube に上げられる」。録画方式は SPEC 6.3・TECH 7 章に従う（ここでは繰り返さない）。M3 の計画は git 履歴（`9954326` 時点の PLAN.md）を参照。

- 統合用ブランチ：`orch/m3.5`（`orch/m3` の `9954326` から作成）
- M3.5 の流れ：マッチ → DataChannel が開く → 両方に「収録する？ OK / NG」（10 秒、無回答は NG）→ 司会が両者の回答から決めて `rec:decision` を送る → 両方とも番組開始（両方 OK なら両端で録画開始・「収録中」表示）→ エンディングの終わりで録画停止 → 保存画面 → トップへ
- 範囲外：YouTube Data API での直接アップロード（SPEC 6.3 の「将来」）、WebM の duration 後処理（TECH 7 章）

## 決まったこと（2026-12-17、計画時の質問への回答）
1. **同意は番組の前に取る**。DataChannel が開いたら OP の前に両方へ確認を出す。10 秒で無回答なら NG。両方 OK なら録画付き、それ以外は録画なしで番組を始める
2. **両方 OK なら両端で自動録画**し、それぞれに保存画面を出す（保存しなければ捨てる）
3. **途中で途切れたら（スキップ・相手の退出）途中までの動画も保存できる**。録画があるときだけ、待機には戻らず保存画面を出し、「待機に戻る」「トップへ」を押してから次へ。録画が無いときは今どおり自動で待機へ
4. **録画にテロップを入れる**。1280×720 固定の合成 canvas に、毎フレーム 3D の絵 + タイトル・パート名・お題カード・エンディングの文言を 2D で描いて録る。カンペ・4 択・残り時間・開発用スキップ・「収録中」は録画に入れない

## 設計の要点（指示役が決めた。各タスクの前提）
- **同意のメッセージ**：`rec:consent { accepted }`（ゲスト→司会）、`rec:decision { isRecording }`（司会→ゲスト）。TECH 5.4 の `rec:state` は使わず、この 2 つに置き換える（停止は両端がエンディング・途切れで各自止めるので通知不要）
- **司会が正**：司会は自分の回答（10 秒）とゲストの回答（通信の遅れを見て 12 秒）を待ち、両方そろうか期限で決める。片方でも NG / 期限切れなら録画なし。ゲストは自分の回答後「相手の回答を待っています」を出し、`rec:decision` で決まる
- **番組の開始**：司会は `rec:decision` を送った直後に `runner.start`。ゲストは `rec:decision` を受けてから `runner.start`（ここで `guest:profile` が飛ぶ）。DataChannel は順序保証なので、ゲストは必ず決定 → `show:segment` の順に受け取り、司会は running 中に `guest:profile` を受ける（showController は idle 中のメッセージを捨てるため、この順にする）
- **音声の録音経路**：BGM は `MediaPlayer` の出力先を GainNode（BGM バス）にし、バス → スピーカー と バス → 録画用 `MediaStreamDestination` の両方へ。自分のマイク・相手の受信音声は録画用にだけつなぐ（スピーカーにはつながない。相手の声は今どおり `<audio>` で鳴る）
- **合成 canvas への描画**は `studio.render()` の直後に同じフレーム内で行う（WebGL の描画バッファは次のフレームで消えるため）
- 録画できない端末（`MediaRecorder` 非対応など）は、その端末だけ録画しないで番組は続ける。理由をエラー表示ではなく通知で出す

## 依存関係

```
T-351 ── T-352 ──┐
T-353 ───────────┼─ T-356
T-354 ───────────┤
T-355 ───────────┘
```
T-351・T-353・T-354 → T-352・T-355 → T-356 の順に振る（並列は 3 体まで）。T-352 と T-353・T-354 は同じ `web/src/record/` だが触るファイルは重ならない。

---

### T-351 録画の同意メッセージ（shared）
- 種類：logic
- やること：`peerMessageSchema` に `rec:consent`（`accepted: boolean`、`sentAt`）と `rec:decision`（`isRecording: boolean`、`sentAt`）を strictObject で追加。向きは受信側で検査する旨のコメントを既存の番組用メッセージと揃える。テストを追加（正常・型違い・余分なキー）
- 触ってよいファイル：`shared/src/protocol.ts`、`shared/src/protocol.test.ts`
- 完成の条件：`npm run lint && npm run typecheck && npm test -- protocol` が通る
- 依存：なし
- 状態：completed

### T-352 同意の状態機械（純粋関数）
- 種類：logic
- やること：`web/src/record/consent.ts` に `transitionConsent(state, event) => { state, effects }`（副作用なし・時刻は引数）。
  - 状態：`idle` → `asking`（自分の回答待ち）→ `waiting-peer`（ゲスト：決定待ち／司会：ゲストの回答待ち）→ `decided { isRecording }`
  - イベント：`start(nowMs)`、`answer(accepted, nowMs)`、`peer-message(message, nowMs)`、`tick(nowMs)`、`reset`
  - 効果：`send`（PeerMessage）、`decided { isRecording }`（1 回だけ）
  - 規則：自分の回答期限 10 秒（期限切れは NG として扱い、ゲストは `rec:consent false` を送る）。司会がゲストの回答を待つ期限は `start` から 12 秒。司会は両方そろうか期限で決め、`rec:decision` を送って `decided`。ゲストは `rec:decision` で `decided`。向き違いのメッセージ（司会が `rec:decision` を受ける等）・`decided` 後のメッセージ・二重回答は無視。`reset` で `idle`。秒数は名前付き定数
  - UI 用に「自分の回答の残り ms」「今の段階」を返す関数も用意する
- 触ってよいファイル：`web/src/record/consent.ts`、`web/src/record/consent.test.ts`
- 完成の条件：`npm run lint && npm run typecheck && npm test -- consent` が通る。テストに「両方 OK」「片方 NG」「司会が無回答」「ゲストが無回答（10 秒で false 送信）」「ゲストの回答が来ない（12 秒で NG 決定）」「decided が 1 回だけ」「向き違い無視」を含む
- 依存：T-351
- 状態：completed

### T-353 録画器と音声ミックス
- 種類：logic
- やること：
  - `web/src/record/recorder.ts`：`pickMimeType(isTypeSupported)`（`video/webm;codecs=vp9,opus` → `vp8,opus` → `video/webm`、どれも不可なら null）。`ShowRecorder`：映像トラックと音声トラックから `MediaRecorder` を作り `start(1000)` でチャンクを貯める。`stop(): Promise<Blob>`（`onstop` を待って Blob 化。すでに止まっていれば reject せず、それまでのチャンクの Blob で解決）、`discard()`。`MediaRecorder` のコンストラクタは注入可能にしてテストする。映像ビットレートは名前付き定数（2.5Mbps）
  - `web/src/record/audioMix.ts`：`createRecordingAudioMix(audioContext)` が録画用 `MediaStreamDestination` と BGM バス（GainNode。スピーカーと録画先の両方へ接続）を作り、`addStream(stream)`（マイク・相手の受信音声を録画先にだけつなぐ。同じストリームの二重接続は無視）と `dispose()` を持つ
  - `web/src/record/fileName.ts`：`recordingFileName(date)` → `tetsuko-online-YYYYMMDD-HHMM.webm`（ローカル時刻）
- 触ってよいファイル：`web/src/record/recorder.ts`、`web/src/record/audioMix.ts`、`web/src/record/fileName.ts` と各 `*.test.ts`
- 完成の条件：`npm run lint && npm run typecheck && npm test -- record` が通る
- 依存：なし
- 状態：completed

### T-354 録画用の合成 canvas（テロップ）
- 種類：logic
- やること：`web/src/record/compositor.ts` に `RecordingCompositor`（1280×720 の 2D canvas を内部に持つ。DOM には付けない）。`draw(source: HTMLCanvasElement, telop: ShowOverlayState | null)` で、source を 16:9 に cover で切り抜いて描き、その上に telop を描く。描くのは：オープニングのタイトル（`SHOW_TITLE`）、パート名（左上の小さな帯）、決まったお題の本文（下部のカード、長文は折り返し）、エンディングの「ご出演ありがとうございました」。描かないもの：カンペ・4 択・残り時間・スキップ。`captureStream(fps)` を公開。純粋なレイアウト関数 `coverRect(srcW, srcH, dstW, dstH)` と `wrapText(text, maxWidth, measure)`（日本語は 1 文字単位で折り返す）をテストする。見た目は `web/src/ui/showOverlay.ts` の CSS（`web/index.html`）の配色に寄せる
- 触ってよいファイル：`web/src/record/compositor.ts`、`web/src/record/compositor.test.ts`
- 完成の条件：`npm run lint && npm run typecheck && npm test -- compositor` が通る。テストに `coverRect`（横長・縦長・同比率）と `wrapText`（空文字・1 行に収まる・折り返す・1 文字が幅を超える）を含む
- 依存：なし
- 状態：completed

### T-355 同意ダイアログ・収録中表示・保存画面（UI）
- 種類：ui
- やること：`web/src/ui/recordScreens.ts` と `web/index.html`（要素と CSS）。
  - 同意ダイアログ：「この番組を収録して動画に残しますか？」と注意書き（相手の顔と声も録画され、保存した動画はこちらから消せない旨）、「OK」「NG」、回答の残り秒数。回答後は「相手の回答を待っています」。決まったら「収録します」/「今回は収録しません」を 2 秒ほど出して消す
  - 収録中表示：番組中、右上に「● 収録中」。OP の間だけ「この番組は収録されています」も出す
  - 保存画面：完走時「収録した動画」、途切れたとき「番組が途中で終わりました（途中まで保存できます）」。「動画を保存」（`<a download>`、object URL）、YouTube への上げ方の 1 行案内と YouTube Studio へのリンク（`target="_blank" rel="noopener noreferrer"`）、「閉じると動画は消えます」の注意。ボタンは完走時「トップへ」、途切れたとき「待機に戻る」「トップへ」。閉じたら object URL を revoke
  - 関数の形は `showConsent / updateConsent / hideConsent`、`setRecordingIndicator(state)`、`showSaveScreen({ blob, fileName, isPartial }) → Promise<'top' | 'requeue'>` など、main から呼ぶだけで済むものにする。文字列は `textContent` のみ
- 触ってよいファイル：`web/src/ui/recordScreens.ts`、`web/src/ui/recordScreens.test.ts`、`web/index.html`
- 完成の条件：`npm run lint && npm run typecheck && npm test -- recordScreens && npm run build` が通る。テスト（jsdom）で：OK/NG クリックのコールバック、保存画面のボタンごとの戻り値、閉じたときの revoke、途切れ時だけ「待機に戻る」が出ること
- 見た目の条件：main 未結線なので見た目は T-356 でまとめて人間確認
- 依存：なし
- 状態：needs-human-review

### T-356 M3.5 統合
- 種類：ui
- やること：
  - `web/src/app/showAssets.ts`：`loadShowAssets` が BGM の出力先ノードを受け取れるようにする（省略時は従来どおり destination）
  - `web/src/main.ts`：
    - 待機開始時に録画用ミックス（T-353）と合成 canvas（T-354）を用意し、BGM バスを `MediaPlayer` の出力先にする
    - `onChannelOpen` で同意（T-352）を開始し、ダイアログ（T-355）と結ぶ。毎フレーム `tick`。`rec:*` は同意へ、それ以外は runner へ渡す（`call.ts` の振り分けに `rec:*` を追加）
    - `decided` で：司会は `runner.start`、ゲストも `runner.start`（設計の要点どおりの順）。`isRecording` なら自分のマイク・相手の受信音声をミックスに足し、合成 canvas の `captureStream(30)` の映像トラックと合わせて `ShowRecorder` を開始、収録中表示を出す。録画を始められなければ通知して録画なしで続ける
    - renderLoop：`studio.render()` の直後に、録画中なら合成 canvas へ描く（テロップは runner が overlay へ渡す `ShowOverlayState` を DOM と合成 canvas の両方に流す）
    - 終了：`finished` → 録画を止めて Blob を得てから（AudioContext を閉じる前に）leave → 保存画面 → トップへ。途切れ（スキップ・相手の退出）で録画があれば、`call.stop()` で待機をやめ、保存画面 →「待機に戻る」なら同じ役割・同じプロフィールで待機を再開（ボタンのクリック内で `AudioContext` を作り直す）、「トップへ」ならトップ。録画が無ければ今どおり。「やめる」・`pagehide` では録画を捨てる
    - デバッグ表示に 同意の段階・録画中か を追加
  - `docs/SPEC.md`（3 章の流れ、6.1 の OP 行、6.3 の同意方法と途切れ時の保存、9 章の未決から同意を消す）・`docs/TECH.md`（5.4 の表を `rec:consent`/`rec:decision` に、7 章の図に BGM バスと合成 canvas、録画の実装の要点）と `docs/wiki/` の該当ページを更新
- 触ってよいファイル：`web/src/main.ts`、`web/src/app/**`、`web/src/ui/**`、`web/index.html`、`docs/SPEC.md`、`docs/TECH.md`、`docs/wiki/**`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`npm run dev:worker` と `npm run dev` を起動し `/ws` が 101、`/` が 200
- 見た目の条件：同じ PC の Chrome で 1280px。**2 タブではなく 2 ウィンドウを並べる**（裏のタブは `requestAnimationFrame` が止まり、描画も録画も止まるため）。`?showSpeed=10` 可。人間が確認：
  1. 両方 OK → 「収録します」→ 両方に「● 収録中」、OP で「この番組は収録されています」→ エンディング後に両方に保存画面 → 保存した WebM を Chrome で再生すると、3D の絵・タイトル・パート名・お題カード・ED の文言・両者の声・BGM が入っていて、カンペ・4 択・残り時間・収録中表示は入っていない
  2. 片方 NG → 両方に「今回は収録しません」、番組は普通に進み、保存画面は出ずにトップへ
  3. 片方が 10 秒無回答 → NG と同じ
  4. 録画中に司会がスキップ → 両方に「途中で終わりました」の保存画面、裏で次の人とマッチしない。「待機に戻る」で再び待機、「トップへ」でトップ
  5. 保存した WebM を YouTube Studio にアップロードできる（任意）
- 依存：T-352、T-353、T-354、T-355
- 状態：needs-human-review
