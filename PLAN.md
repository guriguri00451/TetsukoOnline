# PLAN — M5「ゲストの着せ替え」

目的：ゲストが Mii のようにパーツを選んで自分のアバターの見た目を作れるようにする。顔はカメラ映像なので、選べるのは**顔以外**（髪・服・アクセサリー・体型・肌）。司会は徹子（`avatar.glb`）で固定。M4 の計画は git 履歴（`2580480` 時点の PLAN.md）を参照。

- 統合用ブランチ：`orch/m5`（`orch/m4` の作業ツリーにある未コミットの変更（部屋 glb・`roomModel.ts`・`build-avatar-glb.mjs`・`web/assets/` ほか）をコミットした上に作る）
- 範囲外：司会の着せ替え／パーツのサムネイル画像（UI は文字と色見本）／顔映像からの肌色の自動推定／アカウント・サーバ保存

## 決まったこと（2026-12-19 人間の回答）
1. 選べるもの：髪型＋髪色、服＋服の色、アクセサリー、体型・背の高さ・肌の色
2. パーツのモデルは Blender MCP で AI が作る。**今の徹子 V3（`web/assets/TetsukoV3/`）の雰囲気**（ローポリ・フラットシェーディング・頭の大きいデフォルメ）に合わせる
3. 司会は徹子で固定。着せ替えはゲストだけ
4. 選んだ見た目は localStorage に保存して次回も使う

## 設計の要点（各タスクの前提）
- **見た目のデータ（`GuestLook`）は「カタログの ID と色の番号」だけ**。自由な RGB や寸法は持たない。DataChannel のメッセージが小さく、zod で全部検証でき、色が徹子の世界観から外れない
  ```ts
  { hair: HairId, hairColor: number, top: TopId, topColor: number, skin: number,
    headAcc: HeadAccId | 'none', faceAcc: FaceAccId | 'none', earAcc: EarAccId | 'none',
    build: 0 | 1 | 2, height: 0 | 1 | 2 }
  ```
  カタログ（ID の一覧・色パレット・既定値）は `shared/src/guestLook.ts` に 1 か所だけ置き、web・glb の検証・UI が全部ここを見る。最初の数の目安：髪型 6／服 4／帽子類 3／メガネ 2／イヤリング 2、パレットは髪 8・服 10・肌 6
- **パーツは 1 つの `web/public/models/guest-parts.glb` に全種類を入れ、表示の切り替えと色の差し替えで組む**（パーツごとに glb を分けない。読み込みが 1 回で済み、ノード名だけで約束できる）。ノード名の約束：
  | ノード | 親 | 中身 |
  |---|---|---|
  | `Torso` | ルート | 胴体。体型は **`Torso` の X・Z スケール**で表す（Y は変えないので首の位置は動かない） |
  | `Body` | `Torso` | 首・手など肌の出る部分 |
  | `Top_<id>` | `Torso` | 服。体型スケールに一緒に乗る |
  | `Neck` > `Head` > `FaceAnchor` | ルート | M4 と同じ約束（TECH 8.1）。`Neck` は `Torso` の子にしない（X・Z だけのスケールの下で回すと歪むため） |
  | `Hair_<id>` / `HeadAcc_<id>` / `EarAcc_<id>` | `Head` | 髪・帽子類・イヤリング。髪の前面は V3 と同じく顔の窓を開けておく |
  | `FaceAcc_<id>` | `FaceAnchor` | メガネ。**`FaceAnchor` の子にして canonical face の cm 座標で置く**ので、顔メッシュの大きさに自動で追従する |
  - 色を差し替えるマテリアルは名前で決める：`Hair`・`TopMain`・`Skin`。それ以外のマテリアル（服の柄・ボタン等）は固定色
  - 帽子は全髪型の上に乗る大きさで作る（髪型ごとの専用版は作らない。多少のめり込みは許容）
  - 背の高さはアバターのルートの一様スケール（3 段階、例 0.92／1.0／1.08）。原点が座面なので座る位置はずれない。寄りのカメラは `FaceAnchor` を狙う作りなので追従する
- **読み込みの方針は `avatar.glb` と同じ**：404・`glTF` で始まらない → 仮パーツ（コードで箱・球・円柱を組んだもの、同じノード名）で動く。あるのに壊れている・カタログの ID に対応するノードが 1 つでも無い → 不足名入りのエラーで止める
- **複製したらマテリアルも複製する**。`SkeletonUtils.clone` はマテリアルを共有するので、そのまま色を変えるとプレビューとゲスト席が同時に変わる
- 通信：新しい `guest:look`（ゲスト→司会）を DataChannel が開いた直後に 1 回送る（`guest:profile` はカンペ用、`guest:look` は描画用で用途が違うので分ける）。司会は届くまで・不正なときは既定の見た目で描く。向きの検証は他の `guest:*` と同じく受信側
- 保存：localStorage の `tetsuko-online.guestLook.v1`。読むときも同じ zod スキーマで検証し、壊れていれば既定値（カタログの ID を消したときに古い保存値で落ちないため）
- 画面：トップで「ゲスト」を選んでいるときだけ「見た目を変える」パネルを出す。カテゴリのタブ＋選択肢（文字）＋色見本、「おまかせ」（ランダム）。選ぶたびにプレビューに即反映。プレビューは役割に合わせて徹子／自分の着せ替えアバターを切り替える

## 依存関係

```
T-501 ──┬─ T-502（Blender）───────────┐
        ├─ T-503 ──┐                 │
        ├─ T-504 ──┼─ T-506 ── T-507 ┤
        └─ T-505 ──┘                 │
                    T-502 の glb を置いて見た目を最終確認
```
T-501 は小さいので先に終わらせる。T-503・T-504・T-505 は触るファイルが重ならないので同時に振る（3 体）。T-502 は Blender が 1 つしか無いので 1 体だけで、T-503 と並行（T-503 は仮パーツで進められる）。

---

### T-501 見た目のカタログと型（shared）
- 種類：logic
- やること：
  - `shared/src/guestLook.ts`：カタログ（`HAIR_IDS`・`TOP_IDS`・`HEAD_ACC_IDS`・`FACE_ACC_IDS`・`EAR_ACC_IDS`、パレット `HAIR_COLORS`・`TOP_COLORS`・`SKIN_COLORS`、`BUILD_SCALES`・`HEIGHT_SCALES`、各 ID の日本語ラベル）、`guestLookSchema`（zod、色番号はパレットの範囲内）、`DEFAULT_GUEST_LOOK`、`randomGuestLook(random: () => number)`
  - `shared/src/protocol.ts`：`peerMessageSchema` に `guest:look`（`look: guestLookSchema`, `sentAt`）を追加
- 触ってよいファイル：`shared/src/guestLook.ts`・`guestLook.test.ts`・`protocol.ts`・`protocol.test.ts`・`shared/src/index.ts`（あれば）
- 完成の条件：`npm test -- guestLook protocol` が通り、`npm run lint && npm run typecheck` も通る。テストに：既定値がスキーマを通る／パレット外の番号・未知の ID・余計なキーは弾く／`randomGuestLook` が固定の乱数で決まった結果を返し、常にスキーマを通る
- 依存：なし
- 状態：ready

### T-502 パーツモデル（Blender MCP）
- 種類：asset
- やること：
  - 徹子 V3 と同じ作風で、ゲスト用の素体＋全パーツを作る。ソースは `web/assets/GuestV1/`（`build_guest_parts.py`・`guest_parts.blend`・正面と 3/4 のプレビュー画像・README）
  - `web/assets/GuestV1/export_guest_parts.py`：「設計の要点」のノード名・マテリアル名・原点（座面）・単位 m・Y-up に合わせて `web/public/models/guest-parts.glb` へ書き出す（V3 の `export_avatar.py` と同じ流れ。スケールも徹子と並んで違和感のない寸法に合わせる）
  - ID は T-501 のカタログと完全に一致させる
- 触ってよいファイル：`web/assets/GuestV1/**`、`web/public/models/guest-parts.glb`
- 完成の条件：書き出しスクリプトを Blender の `-b` で流すと glb ができる。T-503 の `loadGuestPartsTemplate` で検証してエラーが出ない（T-503 が先に終わっていれば）。三角形数の合計が徹子 V3 と同程度（目安 2 万以下）
- 見た目の条件：全髪型・全服・アクセサリーを並べたプレビュー画像を人間が確認。徹子と並べて作風が揃っていること、髪が顔の窓を塞がないこと
- 依存：T-501
- 状態：pending

### T-503 着せ替えアバターの組み立て（studio）
- 種類：logic
- やること：
  - `web/src/studio/guestAvatar.ts`：
    - `GUEST_PARTS_URL = '/models/guest-parts.glb'`、`loadGuestPartsTemplate(fetchFn, parse)`（`avatarModel.ts` と同じ「無い／壊れている」の方針。カタログの全 ID のノードと `Hair`/`TopMain`/`Skin` マテリアルを検証し、不足は名前を並べたエラー）
    - `createPlaceholderGuestParts()`：glb が無いときの仮パーツ（同じノード名・マテリアル名。形は箱・球・円柱で、髪型ごとに形が違うことが分かれば十分）
    - `createGuestAvatarFactory(template | null)`：複製時にマテリアルも複製する
    - `applyGuestLook(avatar, look)`：表示の切り替え・色・`Torso` の X・Z スケール・ルートの一様スケール。何回呼んでも同じ結果（前の選択を消してから付ける）
  - `web/src/studio/seats.ts`・`scene.ts`：`createStudioScene` の options を `createHostAvatar` / `createGuestAvatar` に分け、司会席とゲスト席で別の factory を使う（今は両席とも同じ factory）
  - `web/src/studio/index.ts`：export を追加
- 触ってよいファイル：`web/src/studio/guestAvatar.ts`・`guestAvatar.test.ts`・`seats.ts`・`scene.ts`・`index.ts`・`studio.test.ts`
- 完成の条件：`npm test -- guestAvatar studio` が通り、`npm run lint && npm run typecheck && npm run build` も通る。テストに：404 → null／ノード不足 → 不足名入りのエラー／複製した 2 体の片方の色を変えてももう片方は変わらない／`applyGuestLook` を 2 回（違う髪型）呼ぶと髪が 1 つだけ見える／`'none'` でアクセサリーが全部消える／メガネが `FaceAnchor` の子
- 依存：T-501
- 状態：pending

### T-504 着せ替えの画面と保存（ui）
- 種類：ui
- やること：
  - `web/src/app/lookStorage.ts`：`loadGuestLook(storage)` / `saveGuestLook(storage, look)`。`Storage` を注入できる形に。読めない・壊れている・スキーマ不一致は既定値（`console.warn` に理由）
  - `web/src/ui/lookEditor.ts`：パネルの描画と選択。カテゴリのタブ（髪型・髪色・服・服の色・アクセサリー・体型・肌）、選択肢（`textContent` のみ）、色見本、「おまかせ」。`mountLookEditor(root, { initial, onChange })` → `{ setVisible, getLook }`。main.ts には結線しない（T-506）
  - `web/index.html`：パネルの要素と CSS（トップ画面の既存のトーンに合わせる。1280px 基準、Android で崩れない）
- 触ってよいファイル：`web/src/app/lookStorage.ts`・`web/src/ui/lookEditor.ts` とそれぞれの `*.test.ts`、`web/index.html`
- 完成の条件：`npm test -- lookStorage lookEditor` が通り、`npm run lint && npm run typecheck && npm run build` も通る。テストに：保存 → 読み込みで同じ値／壊れた JSON・未知の ID・キー無し → 既定値／選択肢をクリックすると `onChange` が新しい look で 1 回呼ばれる／「おまかせ」で全カテゴリが変わりうる
- 見た目の条件：T-506 でまとめて確認
- 依存：T-501
- 状態：pending

### T-505 `guest:look` の送受信
- 種類：logic
- やること：ゲストは DataChannel が開いた直後に `guest:look` を 1 回送る。司会は受けたら呼び出し側へ渡す（`startCall` の options に `onGuestLook?: (look) => void` を足すなど、既存の `guest:profile` の流し方に合わせる）。向きの検証（ゲスト→司会以外は捨てる）は受信側
- 触ってよいファイル：`web/src/app/call.ts`・`callLogic.ts`・`callLogic.test.ts`・`showRunner.ts`・`showRunner.test.ts`
- 完成の条件：`npm test -- callLogic showRunner` が通り、`npm run lint && npm run typecheck && npm run build` も通る。テストに：ゲストがチャネル open で 1 回送る／司会は送らない／司会が受けると `onGuestLook` が呼ばれる／ゲストが `guest:look` を受けても無視
- 依存：T-501
- 状態：pending

### T-506 M5 統合
- 種類：ui
- やること（`web/src/main.ts`）：
  - `guest-parts.glb` を `loadGuestPartsTemplate` で読み、司会席は徹子、ゲスト席は着せ替えアバターで `createStudioScene`
  - プレビューを 2 体（徹子・着せ替え）持ち、トップの役割の選択で表示を切り替える。ゲストのときだけ `lookEditor` を出し、`onChange` で `applyGuestLook`＋`saveGuestLook`
  - 起動時に `loadGuestLook(localStorage)` を自分のプレビューに反映
  - 通話：自分がゲストなら自分の look をゲスト席へ。司会なら、ゲスト席は既定の見た目で始め `onGuestLook` で差し替え、相手が抜けたら既定に戻す
- 触ってよいファイル：`web/src/main.ts`、`web/index.html`（結線に必要な最小限）
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`guest-parts.glb` が無い状態でも起動してコンソールにエラーが出ない
- 見た目の条件：`/` を 1280px（指示役はカメラ無しで撮れるトップのゲスト選択＋パネルまで）。人間が確認：着せ替え → リロードで残っている／2 ウィンドウで司会側に相手の着せ替えが出る／メガネが顔の映像の上に正しく乗る／体型・背を変えても寄りのカメラで顔が切れない
- 依存：T-503、T-504、T-505（T-502 の glb があればそれで、無ければ仮パーツで確認）
- 状態：pending

### T-507 docs 更新
- 種類：logic
- やること：`docs/SPEC.md`（2 章の決定事項・3 章のフロー 1〜2・6 章のアバター・8 章に M5 行・9 章）、`docs/TECH.md`（5.4 章に `guest:look`、8 章に「着せ替えパーツの約束」と保存）、`docs/wiki/`（`tech/` に `guest-parts-contract.md` を新規、`spec/studio-and-avatar.md`・`spec/screens.md`・`tech/datachannel-messages.md`・`milestones/roadmap.md`・`open-questions.md`・`log.md`）に「決まったこと」と T-501〜T-506 の結果を反映
- 触ってよいファイル：`docs/**`
- 完成の条件：`npm run lint` が通る
- 依存：T-506
- 状態：pending
