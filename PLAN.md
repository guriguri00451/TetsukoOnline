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
- 状態：pending

### T-002 canonical face model を JSON 化
- 種類：logic
- やること：
  - MediaPipe の `canonical_face_model.obj`（Apache-2.0）を `web/assets/face/` に置き、出典とライセンスを同じフォルダの `README.md` に書く
  - 変換スクリプト `web/scripts/convert-face-model.ts`（obj → `web/src/face/canonical-face.json`：`positions`(468×3)・`uvs`(468×2)・`indices`）。パーサは純粋関数 `parseObj()` として分け、`npm run build` 前に走るよう prebuild に組み込むか、生成物をコミットする（後者を推奨：ビルドを単純に保つ）
  - obj の頂点 i と UV の対応が崩れていないか（obj は `f v/vt` 形式で頂点と UV のインデックスが別の可能性がある）を確認し、崩れていれば頂点単位に揃える
- 触ってよいファイル：`web/assets/face/**`、`web/scripts/**`、`web/src/face/canonical-face.json`、`web/src/face/canonicalFace.ts`、`web/src/face/*.test.ts`、`web/package.json`（scripts のみ）
- 完成の条件：`npm test -- canonicalFace` が通る。テスト内容：頂点 468 個、UV 468 個で全て [0,1]、indices の長さが 3 の倍数で全て 468 未満
- 依存：T-001
- 状態：pending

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
- 状態：pending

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
- 状態：pending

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
- 状態：pending

### T-006 M0 統合（自分の顔がアバターに乗る）
- 種類：ui
- やること：`web/src/main.ts` でつなぐ。カメラ許可 → tracker → unwrap canvas を `CanvasTexture` で顔メッシュに貼る → 姿勢を slerp で首・頭に反映。顔ロスト時は首を正面に戻す。画面隅に FPS（推論・描画）と yaw/pitch を出すデバッグ表示
- 触ってよいファイル：`web/src/main.ts`、`web/index.html`、`web/src/ui/**`、`web/src/debug/**`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る
- 見た目の条件：`/` を 1280px と 375px で。人間がカメラで「顔が貼られる・頭の向きに追従・横を向きすぎると前回フレーム保持・顔の上下が正しい・30fps 前後」を確認
- 依存：T-004、T-005
- 状態：pending

---

## 承認時に決めてほしいこと
1. 未コミットの `docs/TECH.md` と `docs/architecture/` を、`orch/m0` の最初のコミットとして入れてよいか（ワーカーの worktree はコミット済みの内容しか見えないので、入れないと TECH.md を読めない）
2. MediaPipe の wasm とモデル（`face_landmarker.task`）の置き場所：CDN からバージョン固定で読む（推奨・M0 は手軽さ優先）／`web/public/` に同梱する
3. 見た目の確認はカメラが要るので、指示役のスクショ判定（第2段階）はビルド成功とページが開くことの確認までになる。実質の確認は人間にお願いする形でよいか
