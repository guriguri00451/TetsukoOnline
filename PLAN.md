# PLAN — M0「ローカル顔メッシュ」

目的：SPEC 8 章 M0「自分の顔が UV 展開されて 3D 顔メッシュに貼られ、頭の向きに追従する」。設計は TECH.md 1〜4・8 章に従う（ここでは繰り返さない）。

- 統合用ブランチ：`orch/m0`（main から作成）
- 範囲外：`worker/`（Cloudflare Worker）と WebRTC は M1。M0 では `web/` と `shared/`（空の protocol.ts のみ）だけ作る
- テスト：`vitest`。カメラ・WebGL・MediaPipe が絡む部分は自動テストできないので、純粋関数に切り出してテストし、見た目は人間が確認（needs-human-review）

## 依存関係

```
T-001 ─┬─ T-002 ─┬─ T-004 ─┐
       └─ T-003 ─┴─ T-005 ─┴─ T-006
```
T-002/T-003 と T-004/T-005 はそれぞれ並列可（触るファイルが重ならない）。

---

### T-001 モノレポ雛形 + プロジェクト CLAUDE.md
- 種類：logic
- やること：
  - ルート `package.json`（npm workspaces：`web`, `shared`）、`tsconfig.base.json`、ESLint（flat config）+ Prettier、`.gitignore`（`node_modules`, `dist`, `.dev.vars`, `.wrangler`）
  - ルートスクリプト：`npm run lint` / `npm test`（vitest）/ `npm run typecheck` / `npm run build` / `npm run dev`
  - `web/`：Vite + TypeScript + `three`。`index.html` と空の `src/main.ts`（canvas を 1 枚出すだけ）。TECH 1 章のディレクトリ（`face/ studio/ net/ show/ record/ ui/`）のうち M0 で使う `face/`・`studio/` だけ作る
  - `shared/src/protocol.ts`：空のエクスポートのみ
  - `vitest` のサンプルテスト 1 本（雛形が動く確認用）
  - プロジェクトの `CLAUDE.md`：セットアップ（`npm ci`）、テスト・lint・typecheck・build・dev のコマンド、`docs/` への参照。30 行以内
- 触ってよいファイル：ルート直下の設定ファイル類、`CLAUDE.md`、`web/**`、`shared/**`
- 完成の条件：`npm ci && npm run lint && npm run typecheck && npm test && npm run build` がすべて成功
- 依存：なし
- 状態：completed

### T-002 canonical face model を JSON 化
- 種類：logic
- やること：
  - MediaPipe の `canonical_face_model.obj`（Apache-2.0）を `web/assets/face/` に置き、出典とライセンスを同じフォルダの `README.md` に書く
  - 変換スクリプト `web/scripts/convert-face-model.ts`（obj → `web/src/face/canonical-face.json`：`positions`(468×3)・`uvs`(468×2)・`indices`）。パーサは純粋関数 `parseObj()` として分け、`npm run build` 前に走るよう prebuild に組み込むか、生成物をコミットする（後者を推奨：ビルドを単純に保つ）
  - obj の頂点 i と UV の対応が崩れていないか（obj は `f v/vt` 形式で頂点と UV のインデックスが別の可能性がある）を確認し、崩れていれば頂点単位に揃える
- 触ってよいファイル：`web/assets/face/**`、`web/scripts/**`、`web/src/face/canonical-face.json`、`web/src/face/canonicalFace.ts`、`web/src/face/*.test.ts`、`web/package.json`（scripts のみ）
- 完成の条件：`npm test -- canonicalFace` が通る。テスト内容：頂点 468 個、UV 468 個で全て [0,1]、indices の長さが 3 の倍数で全て 468 未満
- 依存：T-001
- 状態：completed

### T-003 頭部姿勢の計算（純粋関数）
- 種類：logic
- やること：`web/src/face/pose.ts` に TECH 3.3・4 章の計算を置く
  - MediaPipe の変換行列（4×4・列優先・cm・右手系）→ Three.js の `Quaternion` + `Vector3` への変換（座標変換はこの 1 か所だけ）
  - yaw / pitch の取り出しと、`shouldSkipUnwrap(yaw, pitch)`（しきい値 |yaw|>40°・|pitch|>30° は名前付き定数）
  - 首:頭 = 3:7 への回転分配、平行移動のクランプ
  - 受信側用の slerp 補間ヘルパ（M0 では自分の姿勢に使う）
- 触ってよいファイル：`web/src/face/pose.ts`、`web/src/face/pose.test.ts`
- 完成の条件：`npm test -- pose` が通る。最低限：単位行列 → 回転なし、yaw 45° → skip true / 30° → false、pitch の境界値、3:7 分配で首×頭の合成が元の回転に一致
- 依存：T-001
- 状態：completed

### T-004 顔トラッキング + UV 展開
- 種類：ui
- やること：
  - `web/src/face/tracker.ts`：`FaceLandmarker`（TECH 2 章の設定）を `requestVideoFrameCallback` で回す。顔ロスト時のコールバック
  - `web/src/face/unwrap.ts`：512×512 の素の WebGL canvas に TECH 3.2 のシェーダで展開。インデックスと UV は固定、ランドマークは `bufferSubData`。skip 時は描かない（前回の絵を保持）
  - ランドマーク → texcoord 配列の変換（虹彩 468〜477 を捨てる・y 反転）は純粋関数に分けてテスト
  - 確認用ページ `/debug-unwrap.html`：左にカメラ映像（鏡像）、右に展開結果
- 触ってよいファイル：`web/src/face/tracker.ts`、`web/src/face/unwrap.ts`、`web/src/face/landmarks.ts`、`web/src/face/*.test.ts`（pose/canonicalFace 以外）、`web/debug-unwrap.html`、`web/src/debug/**`、`web/package.json`（依存追加のみ）、`package-lock.json`
- 完成の条件：`npm test -- landmarks` と `npm run typecheck && npm run build` が通る
- 見た目の条件：`/debug-unwrap.html` を 1280px で。展開画像が正面向きの顔として UV 配置に並ぶ（人間がカメラで確認）
- 依存：T-002、T-003
- 状態：completed

### T-005 仮アバターと顔メッシュ
- 種類：ui
- やること：
  - `web/src/studio/`：Three.js のシーン・カメラ・ライト。仮アバター（箱の胴体＋球の後頭部）をコードで生成し、TECH 8.1 のノード名 `Neck` / `Head` / `FaceAnchor` を持たせる
  - ノード名で探す関数 `findRequiredNodes(root)`（足りなければ不足ノード名を含むエラー）
  - 顔メッシュ：canonical face のジオメトリ + 任意のテクスチャ、`MeshBasicMaterial`、`SRGBColorSpace`。UV の上下（`flipY`）をテスト用チェッカーテクスチャで確認できるようにする
  - `setHeadPose(neckQuat, headQuat, position)` で姿勢を反映
- 触ってよいファイル：`web/src/studio/**`
- 完成の条件：`npm test -- studio` が通る（仮アバターに 3 ノードがある／欠けたときのエラーメッセージ）。`npm run typecheck` が通る
- 見た目の条件：T-006 でまとめて確認
- 依存：T-002、T-003
- 状態：completed

### T-006 M0 統合（自分の顔がアバターに乗る）
- 種類：ui
- やること：`web/src/main.ts` でつなぐ。カメラ許可 → tracker → unwrap canvas を `CanvasTexture` で顔メッシュに貼る → 姿勢を slerp で首・頭に反映。顔ロスト時は首を正面に戻す。画面隅に FPS（推論・描画）と yaw/pitch を出すデバッグ表示
- 触ってよいファイル：`web/src/main.ts`、`web/index.html`、`web/src/ui/**`、`web/src/debug/**`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る
- 見た目の条件：`/` を 1280px と 375px で。人間がカメラで「顔が貼られる・頭の向きに追従・横を向きすぎると前回フレーム保持・顔の上下が正しい・30fps 前後」を確認
- 依存：T-004、T-005
- 状態：completed

### T-007 口の開閉（jawOpen だけ使う・M0 追加）
- 種類：ui
- 背景：UV 展開は口を閉じた canonical 配置に貼り直すので、口を開けると口の中が細い唇の隙間に縮んで写り、受信側メッシュも閉じた形のまま。人間が `/` で確認して判明。方針は「blendshape は `jawOpen` だけ使う」（人間が決定。SPEC 5 章・TECH 2 章を更新する）
- やること：
  - `FaceLandmarker` の `outputFaceBlendshapes` を有効にし、`jawOpen`（0〜1）だけを取り出して `TrackerResult`（face）に載せる。純粋関数 `extractJawOpen(categories)` に切り出してテスト
  - `web/src/face/jaw.ts`：canonical 顔の各頂点の「あごの重み」(0〜1) を計算する純粋関数（口の上唇側は 0、下唇・あご先は 1、あごの付け根に近い側面は弱める）。口の位置は canonical の頂点 13・14（内唇の上下）の y などから決め、マジックナンバーは名前付き定数にする
  - `studio/faceMesh.ts`：`setJawOpen(value)` を追加。あご側の頂点を `value × 最大下降量` だけ下げる（UV は変えない。メッシュが開いた分、縮んでいたテクスチャが引き伸ばされて口が開いて見える）。最大下降量は仮の定数で、URL パラメータ `?jawDrop=<cm>` で上書きでき、人間がリロードだけで調整できる
  - `main.ts`：`jawOpen` を補間して（姿勢と同じ方式の純粋関数に切り出す）`setJawOpen` に渡す。顔ロスト時は 0 に戻す。デバッグ表示に jawOpen を追加
  - SPEC 5 章・TECH 2 章・TECH 5.4（DataChannel のメッセージ）の「blendshape は使わない」を更新し、理由（展開が口の開きで縮む）と M1 で `jawOpen` を DataChannel に載せることを書く
- 触ってよいファイル：`web/src/face/tracker.ts`、`web/src/face/jaw.ts`、`web/src/face/jaw.test.ts`、`web/src/studio/faceMesh.ts`、`web/src/studio/studio.test.ts`、`web/src/app/jaw*.ts`、`web/src/main.ts`、`web/src/ui/debugOverlay*.ts`、`docs/SPEC.md`、`docs/TECH.md`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。追加テスト：`extractJawOpen`（jawOpen が無い入力はエラー）、あごの重み（上唇側 0・あご先 1・左右対称・全て [0,1]）、`setJawOpen(0)` で元の頂点位置、`setJawOpen(1)` で重み付きの頂点だけが下がる
- 見た目の条件：`/` で口を開閉して、メッシュのあごが下がり、口の中が見える（人間が確認。下降量は `?jawDrop=` で調整）
- 依存：T-006
- 状態：completed

### T-008 口の中を暗くする
- 種類：ui
- 背景：T-007 で口は開くが、開いた口の中は縮んだ映像が引き伸ばされて見える。人間の要望で、口の中を真っ暗にする
- やること：内唇の輪（上：78,191,80,81,82,13,312,311,310,415,308／下：95,88,178,87,14,317,402,318,324 と口角 78・308）の頂点だけでできている三角形（= 口の中）を抽出し、`faceMesh.ts` で別グループ（黒い `MeshBasicMaterial`）として描く。黒の濃さは `jawOpen` で決める（閉じているときは見えず、開くほど濃く。立ち上がりはなめらかに）。三角形の抽出は `web/src/face/mouth.ts` の純粋関数にしてテストする
- 触ってよいファイル：`web/src/face/mouth.ts`、`web/src/face/mouth.test.ts`、`web/src/studio/faceMesh.ts`、`web/src/studio/studio.test.ts`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る
- 見た目の条件：`/` で口を開けると、口の中が黒く、閉じると元の唇に戻る（人間が確認）
- 依存：T-007
- 状態：completed

### T-010 口の表情を増やす（mouthPucker・mouthSmile）
- 種類：ui
- 背景：展開は口を閉じた配置に貼り直すので、口の形が変わる表情（「う」の口・笑顔）は、メッシュが動かないと映像が引き伸ばされて平べったく見える。人間の要望で、`jawOpen` に加えて `mouthPucker`（すぼめる）と `mouthSmile`（笑顔）をメッシュ変形で表す（「ある程度表情」）。使う blendshape は口まわりの 3 つだけに限る
- やること：
  - blendshape の取得を `ExpressionWeights = { jawOpen, mouthPucker, mouthSmile }`（各 0〜1）にまとめる。`mouthSmile` は `mouthSmileLeft` と `mouthSmileRight` の平均。純粋関数 `extractExpression(categories)`（見つからない名前はエラー）
  - 頂点ごとの重み：すぼめ（口の中心からの距離で近いほど強い）と笑顔（左右の口角からの距離で近いほど強い）を canonical の頂点番号（口角 61・291、唇の輪など）と座標から計算する純粋関数
  - `faceMesh.ts`：`setExpression(weights)`。元の頂点位置に、あご（既存）・すぼめ（口の中心へ横に寄せて前に出す）・笑顔（口角を上に、外へ）を足す。UV は変えない。口の中の黒の濃さは引き続き `jawOpen` で決める
  - 調整用の URL パラメータ（`jawDrop` と同じ流儀。不正値は warn してデフォルト）：`?puckerX=`（横に寄せる最大の割合 0〜0.8）、`?puckerZ=`（前に出す最大量 cm）、`?smileUp=`（口角を上げる最大量 cm）、`?smileX=`（口角を外へ出す最大量 cm）
  - 補間・ロスト時に 0 へ戻す・デバッグ表示に 3 値を出す。SPEC 5 章・TECH 2 章・5.4 章を「`jawOpen` と口まわりの表情 2 つ」に更新（M1 で 3 つの数値を DataChannel に載せる）
- 触ってよいファイル：`web/src/face/tracker.ts`、`web/src/face/jaw.ts`、`web/src/face/expression.ts`（新規）とそのテスト、`web/src/studio/faceMesh.ts`、`web/src/studio/index.ts`、`web/src/studio/studio.test.ts`、`web/src/app/**`、`web/src/main.ts`、`web/src/ui/debugOverlay*.ts`、`web/src/debug/debugUnwrap.ts`（型を合わせる最小限）、`docs/SPEC.md`、`docs/TECH.md`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る
- 見た目の条件：`/` で「う」の口をすると口がすぼまって前に出る、笑うと口角が上がる、「あ」は今までどおり（人間が確認。調整は URL パラメータ）
- 依存：T-009
- 状態：completed

---

## 承認時に決めてほしいこと
1. 未コミットの `docs/TECH.md` と `docs/architecture/` を、`orch/m0` の最初のコミットとして入れてよいか（ワーカーの worktree はコミット済みの内容しか見えないので、入れないと TECH.md を読めない）
2. MediaPipe の wasm とモデル（`face_landmarker.task`）の置き場所：CDN からバージョン固定で読む（推奨・M0 は手軽さ優先）／`web/public/` に同梱する
3. 見た目の確認はカメラが要るので、指示役のスクショ判定（第2段階）はビルド成功とページが開くことの確認までになる。実質の確認は人間にお願いする形でよいか
