# テチコの部屋オンライン 技術設計（ドラフト v0.1）

> [SPEC.md](./SPEC.md) の「何を作るか」を受けて、「どう作るか」を決める文書。仕様の繰り返しは書かず、章番号で参照する。

## 1. リポジトリ構成

npm workspaces のモノレポにする。クライアントとサーバで通信メッセージの型を共有したいのが理由。

```
web/        フロント（Vite + TypeScript + Three.js）
  src/
    face/       顔トラッキング・UV 展開（M0）
    studio/     3D シーン・アバター・カメラワーク
    net/        シグナリング・WebRTC・DataChannel
    show/       番組進行（タイマー・コーナー・お題・カンペ）
    record/     録画・音声ミックス
    ui/         画面（トップ / 待機 / 本編 / 保存）。花の飾りの色選び `flowerColors.ts`（`pickFlowerColors`）もここ
    styles/     CSS（tokens / base / entry / lobby / look-editor / show / record）
  public/
    models/     glTF（スタジオ・アバター・ゲストの着せ替えパーツ）
    audio/      BGM・ジングル
    media.json  BGM などのファイル指定（6.2 章「コードに直接書かない」の実体）
    topics.json お題リスト
worker/     マッチング / シグナリング（Cloudflare Workers + Durable Objects）
shared/     protocol.ts（WebSocket と DataChannel のメッセージ型）
```

**CSS**（見た目の雰囲気は `docs/ui-design.md`）

- 置き場：`web/index.html` に `<style>` は書かず、`web/src/styles/*.css` に画面ごとに分け、`web/src/main.ts` の先頭で import する（`tokens` → `base` → `lobby` → `look-editor` → `show` → `record` → `entry` の順。カスケード順に効くので並べ替えない）。
- トークン：色・フォント・角丸・余白・動きの長さは `tokens.css` の `--tetsuko-*` に集める。生の色コードは `tokens.css` 以外に書かず、画面側は `var(--tetsuko-*)` と `base.css` の共通クラス（`.tk-panel`・`.tk-title`・`.tk-button`）を使う。
- フォント：Shippori Mincho B1 は Google Fonts を `web/index.html` の `<head>` の `<link>`（`display=swap`）で読み込む。CSS の `@import` は使わない（読み込みが直列になるため）。
- 花の飾り：待機中に出るたびに `pickFlowerColors` で色を引き直し、`--flower-color` に入れる。

フロントの静的ファイルも Worker の static assets で配信し、デプロイ先を 1 つにまとめる（`wrangler deploy` 1 回で済む）。

## 2. 主要ライブラリ

| 用途 | ライブラリ | メモ |
|---|---|---|
| 顔トラッキング | `@mediapipe/tasks-vision` の `FaceLandmarker` | `delegate: "GPU"`、`runningMode: "VIDEO"`、`outputFacialTransformationMatrixes: true`、`outputFaceBlendshapes: true`（`jawOpen` と口まわりの表情 2 つ（`mouthPucker`・`mouthSmile`）だけ使う。UV が口を閉じた配置のため、口の形が変わる表情をメッシュ変形で補うため。SPEC 5 章） |
| 3D | `three` + `GLTFLoader` | |
| サーバ | `wrangler`、Durable Objects | |
| テスト | `vitest` | マッチングのロジックは純粋関数に切り出してテストする |
| メッセージ検証 | `zod` | WebSocket で受けたメッセージは Worker 側で必ず検証する |

## 3. 顔の UV 展開（SPEC 5 章の実装）

### 3.1 使うデータ

MediaPipe の `canonical_face_model.obj`（468 頂点、UV 付き、三角形インデックス付き）をビルド時に JSON に変換して同梱する。**Face Landmarker の出力 i 番目と obj の頂点 i 番目が対応している**ので、これだけで「どの三角形をカメラ映像のどこから取ってくるか」が決まる。出力は 478 点だが、468〜477 は虹彩でメッシュに含まれないので捨てる。

### 3.2 展開の描画

512×512 の専用 canvas（Three.js とは別の素の WebGL コンテキスト）に、次のシェーダで描く。

- 頂点位置 ＝ その頂点の **UV 座標**（`uv * 2.0 - 1.0` でクリップ空間へ）
- テクスチャ座標 ＝ その頂点の **ランドマーク座標**（カメラ映像上の正規化座標。y は反転）
- フラグメント ＝ カメラ映像テクスチャをサンプル

つまり「カメラ映像上の三角形を、UV 空間の決まった位置に貼り直す」処理。ランドマークは毎フレーム `bufferSubData` で更新する。インデックスと UV は固定。

- 推論は `requestVideoFrameCallback` で回し、同じカメラフレームを推論と描画の両方に使う（ずれ防止）
- 自分のプレビューを鏡像にするのは表示側の話で、送るテクスチャは反転しない
- obj の UV は v が上向きなので、Three.js 側で `flipY` と合わせる。M0 で最初に確認する

### 3.3 横を向きすぎたとき・顔を見失ったとき

変換行列から yaw / pitch を出し、**|yaw| > 40° または |pitch| > 30°（仮）なら展開の描画をスキップ**する。canvas は前回の絵を保持するので、`captureStream` からは前回フレームが送られ続ける。顔が検出されないときも同様にスキップし、DataChannel で `face:lost` を送る（受信側は首を正面に戻す）。

### 3.4 送信

- `canvas.captureStream(30)` の映像トラックを `addTrack`
- `RTCRtpSender.setParameters` で `maxBitrate` を 1Mbps 前後に絞る（512×512 の顔だけなので十分。実測で調整）
- `track.contentHint = "detail"`（表情の細部を優先。カクつくなら `"motion"` に変える）

## 4. 頭部姿勢

- `facialTransformationMatrixes[0]` から回転（クォータニオン）と平行移動を取り出す。MediaPipe の座標系（cm 単位・右手系）から Three.js へ変換する関数を 1 か所に置く
- アバターは座っているので、**回転は首と頭のボーンに 3:7 程度で分配**、平行移動は小さくクランプして頭の揺れ程度にだけ使う
- 受信側は届いた最新値に向けて slerp で補間する（30Hz の階段状の動きを消すため）
- 映像は jitter buffer の分だけ DataChannel より遅れて届く。顔と首の向きがずれて見えたら、受信側で姿勢を固定時間（例：100ms）遅らせて適用する。設定値として持っておき、M1 で調整する

## 5. 通信

### 5.1 シグナリング / マッチング（Worker + DO）

- 全員が 1 つの DO（`Lobby`）に WebSocket でつながる。DO がそのまま SDP / ICE の中継もする（相手のソケットが同じ DO にいるので転送するだけ）
- WebSocket はハイバネーションを使わない普通の `accept()` にする。ハイバネーションを使うとメモリ上の待機キューが消えうるので、復元処理（`serializeAttachment` から再構築）が必要になる。ハッカソンではそこまでやらない
- **固定ルームは廃止**：クライアントは接続したら `queue`（役割 `host` / `guest`）を送るだけ。旧 `join` / `joined` / `peer-joined` / `room-full` と `?room=` は M2 で削除した。
- **セッション指定（展示用）**：`?session=<id>`（英数字と `-` の 1〜32 文字）で開くと `queue` に `session` を載せ、同じ `<id>` の司会とゲストだけで組む。ランダムマッチの待機とは混ぜない。不正な `<id>` はトップでエラーにし、ランダムマッチへフォールバックしない。同じセッション・同じ役割の 2 人目は `error`（`session-role-taken`）で弾く。セッション内は 2 人だけなので 5.2 の直前の相手の除外は適用しない。認証は無く、ID を知っていれば入れる（推測されにくい ID を使う運用）
- **観戦者モード（展示用）**：`?session=<id>&watch` で開くとカメラ・マイク・3D を使わず `watch` を送る（1 セッション 1 人。2 人目は `session-spectator-taken`）。司会スマホが合成 canvas（`record/compositor.ts`）の `captureStream` と録画用ミックス（`record/audioMix.ts`）の音声を、**2 本目の `RTCPeerConnection`**（司会が offer、観戦者は受信専用）で送る。ゲストとの接続とは独立で、観戦者の出入り・失敗は番組に影響しない
  - シグナリング：クライアントの `signal` に宛先 `to: 'spectator'`（司会→観戦者）、サーバの `signal` に送信元 `from: 'spectator'`（観戦者→司会）。観戦者の `signal` は常にセッションの司会へ届く。司会には `spectator-joined` / `spectator-left`（`iceServers` つき）、観戦者には `watching`（`iceServers`）と `session-status`（司会・ゲストが `absent` / `waiting` / `paired` のどれか）を送る
  - 観戦者がいる間だけ司会は合成 canvas を描く（録画の同意とは独立）。映像は 30fps・最大 2.5Mbps（`web/src/net/spectatorSender.ts` の定数。司会スマホの描画がカクつく／粗いときはここで調整する）
  - 観戦画面は既定ミュート（スマホのマイクを PC のスピーカーが拾ってエコーになるのを避ける）。番組中（司会・ゲストとも `paired`）だけ映し、それ以外は「待機中」。回線が切れたら自動でつなぎ直す
- **参加 QR（観戦画面）**：観戦の待機画面に司会用・ゲスト用の QR（`<origin>/?session=<id>&role=host|guest`）を出す。QR は `qrcode` でブラウザ内生成し、外部 API にセッション ID を送らない。`?role=` 付きで開くとトップの役割選択を飛ばす（司会はそのまま待機、ゲストはプロフィール入力から。不正値は無視）。片方が待機に入ると `session-status` でその QR を「参加済み」にし、番組中（両者 `paired`）は QR を隠す
- 組はサーバが `matched` で通知し、相手が抜けると `peer-left` が来る（クライアントは自動で `queue` を送り直す）
- TURN の認証情報は Worker が Cloudflare TURN の API で**マッチ成立のたびに短命のものを発行**し、`matched` メッセージに `iceServers` として載せる。API トークンは `wrangler secret` に置く

### 5.2 マッチングのロジック

司会とゲストをそれぞれ待機の早い順に並べ、先頭から組む。役割は本人が選んだものから変えないので、司会同士・ゲスト同士は何秒待っても組まない（相手がいなければ待ち続ける）。

**直前の相手の除外**：各待機者は `lastPeerId`（直前の相手）を持ち、その相手とは組まない（スキップ直後の再マッチ防止）。待機が 10 秒を超えた人を含む組では解禁し、再び組める。

`matchPairs(waiting, now) => Pair[]` を DO から切り離した純粋関数にして vitest でテストする。

### 5.3 WebRTC

- **司会側が offer を出す**（番組進行・カメラの決定権も司会にあるので、主導側を揃えておく）
- 映像 1・音声 1・DataChannel 1（SPEC 4 章）。音声は `echoCancellation / noiseSuppression` を有効にする
- 接続が `failed` になったら番組を終了して待機に戻す（ICE restart はやらない）

### 5.4 DataChannel のメッセージ

DataChannel は 1 本、reliable・ordered で開く。姿勢は小さいので 30Hz でも問題にならない想定。パケットロス時に姿勢が詰まる（head-of-line blocking）のが目立ったら、姿勢専用に `ordered: false, maxRetransmits: 0` のチャネルを足す。

メッセージは JSON で、型は `shared/protocol.ts` に置く。

| type | 向き | 内容 |
|---|---|---|
| `pose` | 双方 | クォータニオン、平行移動、送信時刻。M1 で `jawOpen`・`mouthPucker`・`mouthSmile`（各 0〜1 の数値）を加える。受信側が口まわりの頂点を動かすのに使う（SPEC 5 章） |
| `face:lost` | 双方 | 顔を見失った |
| `show:segment` | 司会→ゲスト | コーナー番号、そのコーナーの残り ms |
| `show:topic-choices` | 司会→ゲスト | 4 択の候補のお題 ID（お題トークの頭に 1 回） |
| `show:topic` | 司会→ゲスト | 司会が選んだ（または時間切れで決まった）お題 ID |
| `camera` | 司会→ゲスト | `wide` / `host` / `guest` |
| `guest:profile` | ゲスト→司会 | 呼び名・肩書き・紹介してほしいこと。チャネルが開いた直後に 1 回。司会のカンペ用 |
| `guest:look` | ゲスト→司会 | 着せ替えの見た目（`GuestLook`：カタログの ID と色の番号だけ）。チャネルが開いた直後に 1 回。描画用（`guest:profile` はカンペ用なので別にしている）。司会は届くまで・不正なときは既定の見た目で描く |
| `rec:consent` | ゲスト→司会 | 収録の同意（`accepted`）。自分の回答後に 1 回 |
| `rec:decision` | 司会→ゲスト | 録画するか（`isRecording`）。番組開始の直前に 1 回 |

`rec:state`（開始・停止の通知）は使わない。開始は `rec:decision` で揃い、停止は両端がエンディング・途切れで各自止めるので通知が要らない。

- 相手から受け取った文字列を表示するときは `textContent` を使う（`innerHTML` 禁止）
- `guest:look` の向き（ゲスト→司会）は他の `guest:*` と同じく受信側で検査する（`acceptGuestLook`。ゲストが受けたものは捨てる）。中身は `guestLookSchema` で検証済みの ID・番号だけなので、自由な文字列・数値は来ない

## 6. 番組進行とカメラ

### 6.1 進行

- 司会側が `show/timeline.ts` の構成表（SPEC 6.1 の表をそのままデータにしたもの）に沿ってタイマーを回し、コーナーが変わるたびに `show:segment` を送る
- ゲスト側は受け取った「残り ms」から自分の時計で残り時間を表示する。5 分ならずれは気にならないので、時計の同期はしない
- 秒数は構成表のデータを書き換えるだけで調整できるようにする（SPEC 6.1「テストプレイで調整」）
- 実装：`show/showController.ts` の `transitionShow(state, event) => { state, effects }` が状態機械（副作用なし）。`app/showRunner.ts` が効果を出力先（`MediaPlayer`・`StudioScene.setCameraCut`・`showOverlay`・DataChannel 送信）へ振り分け、`finished` で `onFinished` を 1 回呼ぶ。`main.ts` は DataChannel が開いたら `start`、毎フレーム `tick`（司会は音量も渡す）、スキップ・相手の退出で `reset`
- `AudioContext` は「待機」のクリックと同じ同期区間で作って `resume()` する（自動再生の制約）。`media.json`・`topics.json` の取得失敗は待機を始められずエラー表示。個々の音源の読み込み失敗だけは無音で続行
- 終了：`finished` で両者とも `leave` してトップへ戻る。司会が先に `leave` してゲストに退出として届いても、ゲストがエンディング中なら番組の終わりとして扱う
- 開発用 `?showSpeed=N`（1〜60、不正は 1）：司会の時計が N 倍速になる。`import.meta.env.DEV` のときだけ有効。倍速時は `show:segment` の残り ms を実時間に直して送るので、ゲストも同じ速さで進む（ただしゲストの「番組全体の残り」表示は後続パートが等倍のまま足されるため、司会とずれる）

### 6.2 自動カメラワーク

- 司会側で、自分のマイクと相手の受信音声をそれぞれ `AnalyserNode` に通して音量（RMS）を取る
- 片方が 0.8 秒以上優勢なら寄り、両方が同程度に話している・両方黙っているが続いたら引き。**1 カットは最低 3 秒**保持してチカチカを防ぐ
- 決めたら `camera` を送り、両方の画面で同じカットにする
- 注意：Chrome では、受信した WebRTC の音声を Web Audio に流すとき、そのストリームを `<audio>` 要素にも付けておかないと音が流れてこないことがある。受信音声は常に `<audio>`（ミュートしない再生用）にも付ける

## 7. 音声と録画（SPEC 6.3 の実装）

BGM・ジングルは**相手に音声で送らず、両端でローカル再生**する。開始タイミングは `show:segment` で揃う。こうすると相手のマイク越しに BGM を聞かずに済み、録画にもきれいな音で入る。

```
自分のマイク ───────────────────────────────────┐
相手の音声 ──> スピーカー（<audio>）                 ├──> 録画用 MediaStreamDestination ──┐
BGM/ジングル ──> BGM バス(Gain) ──┬──> スピーカー    │                                    ├──> MediaRecorder
                                  └─────────────────┘   合成 canvas.captureStream(30) ──┘
3D canvas ──(毎フレーム)──> 合成 canvas（3D の絵 + テロップ）
```

- 自分のマイクはスピーカーにつながない（ハウリング防止）。マイクと相手の声は録画用にだけつなぐ（相手の声は今までどおり `<audio>` で鳴る）。BGM だけバスを分岐して、スピーカーと録画の両方へ
- `MediaRecorder` は `video/webm;codecs=vp9,opus`、未対応なら `vp8,opus` にフォールバック。`start(1000)` で 1 秒ごとにチャンクを受け取って配列に貯め、最後に Blob にする
- MediaRecorder の WebM は長さ情報（duration）が入らず、プレーヤーによってシークできない。YouTube には問題なく上がるので MVP ではそのまま。気になれば `fix-webm-duration` 等で後処理する
- **録画の進め方**（SPEC 6.3）
  - **司会が正**：司会は自分の回答（10 秒）とゲストの回答（通信の遅れを見て 12 秒）を待ち、両方そろうか期限で決めて `rec:decision` を送る。片方でも NG・期限切れなら録画なし。端末ごとに決めると、片方だけ録れる事故（同意の食い違い）が起きるため
  - **開始順は DataChannel の順序保証に依存**：司会は `rec:decision` の直後に番組を開始、ゲストは `rec:decision` を受けてから開始する。ゲストは必ず「決定 → `show:segment`」の順に受け取り、司会は番組の進行中に `guest:profile` を受ける（番組の状態機械は待機中のメッセージを捨てるため）
  - **合成 canvas**：1280×720 固定。`studio.renderFrame` の `onRecordFrame` の中（同じフレーム内）で、3D の絵を写してからテロップを 2D で描く。WebGL の描画バッファは次のフレームで消えるので、後回しにすると真っ黒になる。固定サイズにするのは、端末ごとの画面サイズで動画の解像度が変わらないようにするため
  - **縦画面の録画**：横画面では画面の 3D をそのまま 16:9 に切り抜いて写す。縦画面では画面の絵が縦のカットなので、録画中だけ `#stage` の描画バッファを「画面の領域」と「録画用の 1280×720 の領域」が両方入る大きさに広げ、左上に重ねて置く。先に録画の領域を従来のカットで描いて合成 canvas へ写し、その上から画面の縦カットと自分の小窓を描く。見せるのは左上の画面の領域だけ（canvas の CSS サイズを広げ、はみ出しは body の `overflow: hidden` で隠す。鏡像の `scaleX(-1)` は `transform-origin` を画面の中心にする）。WebGL コンテキストを 2 つにしないのは、顔の映像テクスチャを毎フレーム 2 回アップロードすることになるため
  - **`MediaRecorder` 非対応の端末**：その端末だけ録画なしで続行し、理由はエラーではなく通知で出す
- 自分のマイクに BGM が回り込むと、相手には BGM が二重に聞こえる。エコーキャンセルで消えない場合に備えて、タイトル画面で「イヤホン推奨」と出す

## 8. 3D スタジオとアバター

### 8.1 モデルとの約束（ノード名）

Blender で作る人とコードの間の取り決め。**この名前さえ守れば、仮モデルから本番モデルへファイル差し替えだけで移行できる。**

| ノード名 | 種類 | 用途 |
|---|---|---|
| `Neck` | ボーン | 首の回転 |
| `Head` | ボーン | 頭の回転 |
| `FaceAnchor` | `Head` の子の空ノード | 顔メッシュを付ける位置・向き・大きさ |
| `CamWide` / `CamHost` / `CamGuest` | スタジオ側の空ノード | カメラワークの 3 カット |
| `SeatHost` / `SeatGuest` | スタジオ側の空ノード | アバターを置く位置 |

仮モデルも同じ名前のノードを持たせ、コード側は常にこの名前で探す。

**glb の置き場所と読み込み**（`web/src/studio/avatarModel.ts`）

- 置き場所は `web/public/models/avatar.glb`（固定パス `/models/avatar.glb`）。ここに置くだけで仮モデルから差し替わる
- モデルの座標：**原点は座面**、単位は m、Y-up。座ったポーズで作る
- 必須ノードは `Neck`・`Head`・`FaceAnchor`。スタジオ側のノード（`CamWide` ほか・`SeatHost`/`SeatGuest`）はモデルに含めない
- glb は起動時に 1 回だけ読み、プレビュー・司会席・ゲスト席の 3 体は `SkeletonUtils.clone` で複製する（骨も別物になる）。胴体の色分けは仮モデルだけで、glb は衣装で司会とゲストを見分ける
- 「無い」の判定：HTTP が **404**、または**先頭 4 バイトが `glTF` でない**とき。Vite・Workers の SPA フォールバックは無いファイルにも `index.html` を 200 で返すので、ステータスだけでは判定できない。無いときは `console.info` を出して仮モデルで動く
- 起動を止めるケース（黙って仮モデルに戻すと、差し替えの失敗に気づけないため）：404 以外の非 OK（500 など）／glb として読めない／必須ノードが無い（不足ノード名入りのエラー）

**部屋（スタジオのセット）**（`web/src/studio/roomModel.ts`・`seats.ts`・`cameras.ts`）

- 置き場所は `web/public/models/room.glb`（元は `web/assets/RoomV1/`。座標は m・Y-up で、カメラ側が +Z、背面の壁が -Z）。無ければ（404 / `glTF` で始まらない）部屋なしの暗い背景で動く。壊れているときは例外で止める（`avatar.glb` と同じ方針）
- 席は部屋の家具に合わせる：**司会＝右のアームチェア（+X）、ゲスト＝左のソファ（-X）**。位置・向きは `SEAT_LAYOUT` に実測値で持つ。部屋を作り直したらここと `WIDE_SHOT` を見直す
- 席の向きは家具どおりにはしない（アームチェアは約 -78°）。顔は平面に映像を貼ったものなので、横を向くと潰れて見える。カメラ側へ振ってある
- `CamHost` / `CamGuest` は座らせたアバターの実際の `FaceAnchor` を狙う（顔の高さはモデルごとに違うため）。`CamWide` は `WIDE_SHOT`（約 4m 引きで 2 席の間 2.6m が 16:9 に収まる）
- **縦画面のカット**：縦長（高さ > 幅）のときは、画面には縦用の 3 カット（`CamWidePortrait` / `CamHostPortrait` / `CamGuestPortrait`、`CameraRig` の子の `CameraRigPortrait`）を出す。録画は常に従来の 3 カット。縦長のカメラは横の画角が 34° になるよう fov を広げる（`fovForAspect`。fov は縦の画角なので、30° のままだと横が 14° 前後しか映らない）。縦の引き（`PORTRAIT_WIDE_SHOT`）は右手前から斜めに撮って 2 人の横の間隔を詰める。構図は `debug-cameras.html` で確認する
- トップのプレビュー（席を隠している間）は部屋も隠す。プレビューは楽屋の鏡（`#mirror`）の内側の矩形にだけ描く（狭い画面では鏡が上に寄るため）。プレビューのアバターは原点（座面の高さ）に置くので、床のある部屋の中だと腰から下が埋まる
- 既知の粗さ：部屋は 535 メッシュ・約 10 万三角形で、まとめ描画はしていない（遅ければメッシュ結合を検討）。ライトは仮のまま

### 8.2 顔メッシュの描画

- canonical face model のジオメトリに、相手の `<video>` から作った `VideoTexture` を貼る。`colorSpace = SRGBColorSpace`
- マテリアルは `MeshBasicMaterial`（ライティングなし）。映像にはすでに本人側の照明が乗っているので、スタジオのライトを重ねると不自然に暗くなる
- 自分のアバターには、送信用の 512×512 canvas を `CanvasTexture` で直接貼る（自分の顔は遅延なし。SPEC 6.3「どちらが録るか」）

### 8.3 ゲストの着せ替えパーツ（SPEC 6.4 章の実装）

**見た目のデータ**：`GuestLook` は「カタログの ID と色の番号」だけ（`shared/src/guestLook.ts`）。カタログ（髪型 7・服 7・帽子類 5・メガネ 3・イヤリング 2・手に持つもの 5、パレットは髪 10・服 10・肌 6、体型・背は各 3 段階）、`guestLookSchema`（zod・strictObject・色番号はパレット範囲内）、`DEFAULT_GUEST_LOOK`、`randomGuestLook` はここ 1 か所に置き、web・glb の検証・UI が全部これを見る。ID を足すときは `guest-parts.glb` のノード名も揃える。

**パーツは 1 つの `web/public/models/guest-parts.glb`**（元は `web/assets/GuestV1/`。書き出しは `export_guest_parts.py`）に全種類を入れ、表示の切り替えと色の差し替えで組む。パーツごとに glb を分けないのは、読み込みが 1 回で済み、ノード名だけで約束できるため。座標は `avatar.glb` と同じ（原点は座面・m・Y-up）。

| ノード | 親 | 中身 |
|---|---|---|
| `Torso` | ルート | 胴体。体型は **X・Z スケール**（`BUILD_SCALES`）で表し、Y は変えない（首の位置が動かないように） |
| `Body` | `Torso` | 首・手など肌の出る部分 |
| `Top_<id>` | `Torso` | 服。体型スケールに一緒に乗る |
| `Neck` > `Head` > `FaceAnchor` | ルート | 8.1 と同じ。`Neck` は `Torso` の子にしない（X・Z だけのスケールの下で回すと歪むため） |
| `Hair_<id>` / `HeadAcc_<id>` / `EarAcc_<id>` | `Head` | 髪・帽子類・イヤリング。髪の前面は徹子 V3 と同じく顔の窓を開ける。`Hair_<id>` は glTF の extras `hatLift` を持つ |
| `FaceAcc_<id>` | `FaceAnchor` | メガネ。canonical face の cm 座標で置くので、顔メッシュの大きさに追従する |
| `HandAcc_<id>` | `Torso` | 手に持つもの。膝の上で組んだ手の位置に置く。体型スケールに手と一緒に乗る（多少の潰れは許容） |

- 色を差し替えるマテリアルは名前で決める：`Hair`・`TopMain`・`Skin`。ほかは固定色
- 帽子は `short` に合わせた大きさで 1 種類だけ作る（髪型ごとの専用版は作らない）。高さは `Hair_<id>` の `hatLift`（m・`Head` ローカルで上方向。無ければ 0）で変える：`applyGuestLook` は表示中の髪の `hatLift` だけ帽子類を元の位置から上へずらす。元の位置からの差で付けるので、何回呼んでも足し算にならない。アフロ・盛り髪の上では小さく乗る、モヒカン・ちょんまげの上にちょこんと乗るのはネタとして許容
- 背の高さはルートの一様スケール（`HEIGHT_SCALES`）。原点が座面なので座る位置はずれず、寄りのカメラは `FaceAnchor` を狙うので追従する
- 約束の外の追加ノード：`Bottom`（ズボン・靴。`Torso` の子、固定色）。検証の対象外で、あっても無くても動く
- 詳細（ノード名の一覧・検証の挙動）は wiki の [guest-parts-contract](./wiki/tech/guest-parts-contract.md)

**読み込みと組み立て**（`web/src/studio/guestAvatar.ts`）

- 読み込みの方針は `avatar.glb` と同じ：404・`glTF` で始まらない → 仮パーツ（箱・球・円柱で組んだもの、同じノード名・マテリアル名）で動く。あるのに壊れている・カタログの ID に対応するノードやマテリアルが 1 つでも無い → 不足名入りのエラーで起動を止める（`loadGuestPartsTemplate`・`validateGuestParts`）
- `applyGuestLook(avatar, look)` は毎回「全部隠してから選んだものだけ出す」ので、何回呼んでも結果は `look` だけで決まる
- **複製したらマテリアルも複製する**。`SkeletonUtils.clone` はマテリアルを共有するので、そのまま色を変えるとプレビューとゲスト席が同時に変わる（プレビュー・ゲスト席は席ごとの factory で別々に作る）

**保存と送信**

- 保存：localStorage の `tetsuko-online.guestLook.v1`（`web/src/app/lookStorage.ts`）。読むときも `guestLookSchema` で検証し、壊れている・カタログの ID を消したあとの古い値なら既定値に戻す。保存の失敗（容量超過・プライベートモード）は警告だけで着せ替えは止めない
- 送信：ゲストは DataChannel が開いた直後に `guest:look` を 1 回送る（5.4）。司会は受けたらゲスト席のアバターに `applyGuestLook` する。司会は自分が着せ替えないので、司会側の自分の見た目は送らない
- 画面：`web/src/ui/lookEditor.ts`（カテゴリのタブ＋選択肢（文字）＋色見本＋「おまかせ」）。トップに「テチコ / ゲスト」のプレビュー切替ボタンがあり、パネルはゲストを選んでいる間だけ出る

## 9. インフラ・デプロイ

構成図は [architecture/architecture.md](./architecture/architecture.md)。サーバが持つのは「マッチングと SDP の中継」だけで、映像・音声・録画ファイルは一切通らない（TURN 経由時を除く）。DB もストレージも持たない。

### 9.1 Cloudflare のリソース

すべて `wrangler.jsonc` 1 ファイルで管理する。ダッシュボードで手作業するのは TURN キーの発行だけ。

| リソース | 設定 | メモ |
|---|---|---|
| Worker `tetsuko-online` | `/ws` を DO へ転送、それ以外は static assets | |
| Durable Object `Lobby` | `migrations` で **`new_sqlite_classes`** として登録 | 無料プランで使えるのは SQLite 版の DO だけ。ストレージは使わないが登録方法はこちらに合わせる |
| Static assets | `web/dist` | vite のビルド結果 |
| TURN キー | ダッシュボードで発行 | Worker から認証情報を発行する API を呼ぶ（5.1） |
| Secrets | `TURN_KEY_ID`、`TURN_KEY_API_TOKEN` | 本番は `wrangler secret put`、ローカルは `.dev.vars`（`.gitignore` に入れる） |

- ドメインはハッカソン中は `*.workers.dev` のまま。独自ドメインは公開するときに決める（M4 の範囲外）
- 環境は「ローカル」と「本番」の 2 つだけ。ステージングは作らない（`wrangler versions upload` でプレビュー URL を出せば足りる）

### 9.2 ローカル開発

- `wrangler dev`（Worker）と `vite`（フロント）を同時に起動し、vite の proxy で `/ws` を wrangler に流す。同じ PC の Chrome 2〜3 タブで M2（マッチ・スキップ）を確認する
- スマホ実機：`getUserMedia` は HTTPS が必須なので、`cloudflared tunnel` で手元の vite を HTTPS 公開して試す
- 同じ LAN 内なら TURN なしでもつながるので、**TURN の動作確認は回線を分けて（片方をスマホのテザリングにする等）やる**。ここを飛ばすと本番で「会場では動いたのに家同士だとつながらない」になる

### 9.3 CI/CD（GitHub Actions）

| トリガー | やること |
|---|---|
| PR | `npm run lint`、`npm run typecheck`、`npm test`、`npm run build` |
| main への push | 上記（デプロイはしない） |
| publish への push | 上記 + `cloudflare/wrangler-action` で `wrangler deploy`（`.github/workflows/ci.yml`） |

本番に出すときは、main を publish に fast-forward で反映する：`git push origin main:publish`。main へのマージでは本番は変わらない。

GitHub の Secrets には `CLOUDFLARE_API_TOKEN`（Workers の編集権限だけ）と `CLOUDFLARE_ACCOUNT_ID` を置く。TURN のトークンは Cloudflare 側の secret なので GitHub には置かない。

#### 初回デプロイ手順

1. `npm ci && npm run build`（`web/dist` を作る。`wrangler deploy` は assets ディレクトリが無いと失敗する）
2. `cd worker && npx wrangler login && npx wrangler deploy`。初回で DO `Lobby` が `new_sqlite_classes` マイグレーションで作られる
3. ダッシュボード（Calls → TURN）でキーを発行し、`cd worker && npx wrangler secret put TURN_KEY_ID` / `npx wrangler secret put TURN_KEY_API_TOKEN`
4. GitHub の Settings → Secrets に `CLOUDFLARE_API_TOKEN`（"Edit Cloudflare Workers" テンプレートから作る）と `CLOUDFLARE_ACCOUNT_ID` を登録。以降は publish への push で自動デプロイ

`ALLOWED_ORIGINS` は本番では同一オリジンで通るため触らない（`wrangler.jsonc` の値は localhost 開発用）。独自ドメインなど追加で許可したいときだけ足す。

#### ロールバック

- 直前の版に戻す：`cd worker && npx wrangler rollback`（バージョン ID を指定することもできる。`npx wrangler deployments list` で一覧）
- 恒久的に戻すなら、問題のコミットを `git revert` して main に入れ、publish に反映する（CI が再デプロイする）
- secrets は rollback の対象外なので、TURN キーを変えたときは別途 `wrangler secret put` が必要

### 9.4 規模と費用の見積もり

ハッカソン〜小規模公開なら無料枠の範囲で収まる見込み。数字は公開前に Cloudflare の料金ページで確認し直すこと。

- **Lobby DO が 1 つなのがボトルネック**：DO 1 つは 1 スレッドで動き、目安で毎秒 1,000 リクエスト程度が上限。シグナリングは 1 組あたり数十メッセージで終わるので、同時待機が数百人までは問題ない。超えたら DO を役割別・地域別に分ける
- **DO の置き場所**：DO は最初にアクセスした人の近くのデータセンターに作られる。遠い地域の人はシグナリングだけ遅くなるが、通話そのものは P2P なので影響しない
- **TURN の通信量**：TURN を経由するのは P2P で直接つながらなかった組だけ（一般に 1〜2 割程度と言われる）。1 組 5 分・映像 1Mbps + 音声で、片方向あたり 40MB 前後。無料枠に対して十分小さい

### 9.5 ログ・監視

- Worker は Workers Logs（`wrangler tail`）で見る。ログに出すのは接続数・マッチ数・エラーだけで、**IP アドレスは出さない**
- クライアント側のエラー収集はやらない。問題は手元のテストプレイで見つける

## 10. 性能の見積もりと測り方

SPEC 7 章の目標（30fps / 300ms）に対して、端末の負荷は「推論 1 回 + UV 展開 1 回 + 3D 描画 1 回 + 映像エンコード・デコード各 1 本 + 録画時はエンコードもう 1 本」になる。録画中が一番重い。縦画面では 3D 描画が最大 3 回（画面の縦カット・自分の小窓・録画中は 16:9）に増える。重ければ録画の領域（`scene.ts` の `RECORD_REGION_WIDTH` × `HEIGHT`）を下げる（合成側が拡大する）。

- 推論が重い端末では、推論だけ 15fps に落として展開は毎フレーム（前回のランドマークで）描く、という逃げ道を用意しておく
- 遅延は `RTCPeerConnection.getStats()` の `roundTripTime` と `jitterBufferDelay` で測り、デバッグ用のオーバーレイに出す

## 11. 技術的な未決事項

- yaw / pitch のしきい値、姿勢の遅延量、ビットレート（いずれも実測で決める）
- DataChannel を 1 本のままでいけるか（5.4）
