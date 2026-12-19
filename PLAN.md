# PLAN — M6「UI の仕上げ」

目的：全画面（非対応・タイトル・カメラ許可・カメラ不可・待機・着せ替え・本編オーバーレイ・同意・保存・エラー）を、機能優先の素朴な見た目から「徹子の部屋のセット」の雰囲気にそろえる。**ロジックと DOM の id・既存クラス名は変えない**（`web/src/ui/*.test.ts` が見ている）。足すのは CSS と、装飾のためのクラス・要素だけ。M5 の計画は git 履歴（`4d03864` の親時点の PLAN.md）を参照。

- 統合用ブランチ：`orch/m6-2`（`b1e84b8` から）
- 範囲外：SP（夜）テーマ／3D の花との連動／Three.js の部屋・アバターの見た目／ロジックの変更

## 決まったこと（2026-12-19 人間の回答）
1. 対象は全画面。CSS は `web/index.html` の `<style>` から `web/src/styles/` に分ける
2. 方向性は徹子の部屋のセットの雰囲気。元ネタは **`docs/ui-design.md`**（色トークン・アーチ・格子・唐草・レイアウト・「やらないこと」はそこが正。このファイルには写さない）。要点：桃色の壁＋クリームの二重枠、緑は「枠と線」だけ（面で塗らない）、金は文字だけ、カード上部はアーチ、動きは 300〜500ms
3. テーマは通常回（昼）だけ
4. 花の色はランダム（画面を開くたび・相手が変わるたび）。UI 側だけで完結させる
5. 番組名・ロゴ風のタイトルはそのまま使う
6. 本編の字幕・名前テロップは画面下部（ガラステーブルの位置）に寄せる
7. フォント（指示役が決めた）：見出し・タイトルは明朝（Shippori Mincho B1、Google Fonts）、本文は端末の丸ゴシック系のまま。今は Web フォントを読んでおらず `M PLUS Rounded 1c` は名前だけなので整理する。合わなければ T-603 で差し替える

## 共通の条件（全タスク）
- 幅 1280px と 375px の両方ではみ出し・重なりが無いこと
- 文字と背景のコントラストが読める（本文は `--tetsuko-ink` 系）。ピンクの壁に金の小さい文字は置かない
- `innerHTML` を使わない（既存方針。`textContent` と DOM 生成だけ）
- 新しい依存パッケージを入れない（フォントは `<link>` で読む）

## 依存関係

```
T-601（CSS 分割）→ T-603（トークン・基本）┬→ T-604（entry 系）
T-602（花の色・logic）────────────────────┼→ T-605（待機・着せ替え）※T-602 も必要
                                          ├→ T-606（本編）※T-602 も必要
                                          └→ T-607（同意・録画・保存）
T-604〜T-607 → T-608（docs）
```

T-601 と T-602 は触るファイルが重ならないので同時に振る。T-604〜T-607 は CSS ファイルが別だが `web/index.html` を触りうるので、**自分の画面のブロックだけ**触る。同時に動かすのは最大 3 体。

---

### T-601 `<style>` を `web/src/styles/` に分割（見た目は変えない）
- 種類：logic
- やること：`web/index.html` の `<style>`（7〜423 行目あたり）を `web/src/styles/` に移す。`base.css`（`#stage`・`#camera`・`#debug`・`#remote-video`・`#audio-prompt`・`#notice`・`#error`）、`entry.css`（`.entry-screen`・`.entry-panel`）、`lobby.css`（`#lobby*`・`#preview-role`）、`look-editor.css`、`show.css`（`#show*`）、`record.css`（`#record-indicator*`・`#save-*`・`#consent-*`）。`web/src/main.ts` の先頭で import する。**セレクタ・値・順序は一切変えない**（カスケード順が変わらないよう、元の出現順に import する）。コメント（WHY を書いたもの）は移す先にそのまま残す
- 触ってよいファイル：`web/index.html`、`web/src/styles/*.css`（新規）、`web/src/main.ts`（import の追加のみ）
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`npm run build` の出力 CSS を、移す前の出力 CSS と比べて、ルールの集合が同じ（順序込みで同じが望ましい。差が出たら理由を報告）。`web/index.html` に `<style>` が残っていない
- 見た目の条件：`/` を 1280px で開いて、移す前と同じに見える（スクショ 1 枚）
- 依存：なし
- 状態：ready

### T-602 花の色をランダムに選ぶ関数（logic）
- 種類：logic
- やること：`web/src/ui/flowerColors.ts` に、花の飾り用の色を選ぶ純関数を作る。`pickFlowerColors(random: () => number, count: number): string[]`。色の候補は 8 色前後（赤・ピンク・白・黄・オレンジ・紫・青・薄緑。`docs/ui-design.md` の「花の色は固定しない」に沿って、緑の枠・桃色の壁に馴染む淡めの色）を定数で持つ。同じ色が続けて並ばない。乱数は引数で受けて、テストで固定できるようにする
- 触ってよいファイル：`web/src/ui/flowerColors.ts`、`web/src/ui/flowerColors.test.ts`
- 完成の条件：`npm test -- flowerColors` が通る。テストに：`count` 個の色が返る／`count` が 0 なら空配列／隣り合う色が同じにならない／乱数を固定すると同じ結果／候補以外の色が返らない
- 依存：なし
- 状態：ready

### T-603 トークンと基本スタイル
- 種類：ui
- やること：`web/src/styles/tokens.css` に `docs/ui-design.md` の `--tetsuko-*` と、フォント・角丸・二重枠・余白・動きの長さ（300〜500ms）のトークンを作る。`base.css` に、桃色の壁の背景（`#stage` の 3D の背面にはみ出さない範囲）、本文の文字色、ボタンの基本（主ボタン＝深緑地＋クリーム文字、副ボタン＝クリーム地＋金枠）、パネルの基本クラス `.tk-panel`（クリーム地＋モールディング二重枠＋上部アーチ `border-radius: 999px 999px 12px 12px` 系）、見出しクラス `.tk-title`（金のグラデーションの明朝）を作る。`index.html` の `<head>` に Shippori Mincho B1 の `<link>`（`display=swap`）を追加。`M PLUS Rounded 1c` の名前だけの指定は整理する。以降の画面タスクはここのトークンとクラスだけを使う
- 触ってよいファイル：`web/src/styles/tokens.css`・`base.css`（新規・編集）、`web/index.html`（`<head>` と `<body>` 直下の装飾要素のみ）、`web/src/main.ts`（tokens.css の import の追加のみ）
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`tokens.css` 以外に生の色コード（`#xxxxxx`）を新しく書かない（`grep` で確認）
- 見た目の条件：`/` を 1280px と 375px で。背景・ボタン・見出しの基本が出ていて 3D の映像を隠さない
- 依存：T-601
- 状態：pending

### T-604 入口の画面（entry 系 4 画面＋エラー表示）
- 種類：ui
- やること：`#entry-unsupported`・`#entry-title`・`#entry-camera-request`・`#entry-camera-error` と `#error` を `.tk-panel` ベースに。タイトル画面は番組名を `.tk-title`（金の飾り文字）で出し、アーチの枠にする。「入室」ボタンは、押すと 300〜500ms でゆっくり閉じる演出（既存の表示切り替えロジックは変えず、CSS の transition だけで見せる）。`entry.css` と `base.css` の `#error` を編集
- 触ってよいファイル：`web/src/styles/entry.css`、`web/index.html`（`#entry-*` ブロックと `#error` だけ）
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`web/src/ui/entryScreens.test.ts` を変更せずに通る
- 見た目の条件：`/` で 4 つの entry 画面とエラー表示を、1280px と 375px で（到達方法はワーカーが `main.ts` と `entryScreens.ts` を読んで報告に書く）
- 依存：T-603
- 状態：pending

### T-605 待機画面と着せ替えパネル
- 種類：ui
- やること：`#lobby`・`#lobby-waiting`・`#lobby-errors`・`#preview-role`・`#lobby-buttons`・`#look-editor` を `.tk-panel` ベースに。待機中の画面の隅に、`pickFlowerColors`（T-602）で色を決めた花の飾りを置く（画面を開くたびに色が変わる。花は CSS で描く簡単な形でよい。呼び出しは `web/src/ui/lobbyScreen.ts` のうち表示するタイミングの 1 か所だけ）。着せ替えのタブ・選択肢・色見本は読みやすさ優先（緑は枠と線）。`lobby.css`・`look-editor.css` を編集
- 触ってよいファイル：`web/src/styles/lobby.css`・`look-editor.css`、`web/index.html`（`#lobby*`・`#preview-role`・`#look-editor` のブロックだけ）、`web/src/ui/lobbyScreen.ts`・`lobbyScreen.test.ts`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`lobbyScreen.test.ts` に「表示するたびに `pickFlowerColors` の結果が花の要素に反映される」テストを足す。`lookEditor.test.ts`・`lobbyForm.test.ts` は変更せずに通る
- 見た目の条件：`/` の待機画面と、ゲスト選択時の着せ替えパネルを 1280px と 375px で
- 依存：T-603、T-602
- 状態：pending

### T-606 本編オーバーレイ
- 種類：ui
- やること：`#show-status`・`#show-opening*`・`#show-topic-choices`・`#show-choice-*`・`#show-topic`・`#show-caption`・`#show-ending`・`#show-skip` を番組のテロップの見た目に。**字幕と名前テロップは画面下部**（ガラステーブル風の半透明帯＋細い金の縁）。名前テロップは「今日のお客様は ○○さん」の形式にする（文言の組み立ては `showOverlay.ts` の表示する 1 か所。呼び名は `textContent` で入れる）。お題 4 択はクリームのカード＋細い緑の縁。カメラ映像を隠しすぎない。花の飾りは OP・エンディングに `pickFlowerColors` で。`show.css` を編集
- 触ってよいファイル：`web/src/styles/show.css`、`web/index.html`（`#show*` ブロックだけ）、`web/src/ui/showOverlay.ts`・`showOverlay.test.ts`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`showOverlay.test.ts` に「名前テロップが『今日のお客様は ○○さん』になる」「呼び名に `<script>` が入っても要素にならずそのまま文字として出る」テストを足す。既存のテストは条件を変えずに通る
- 見た目の条件：本編の各場面（OP・お題 4 択・本編中の字幕・エンディング）を 1280px と 375px で（到達方法はワーカーが報告に書く）
- 依存：T-603、T-602
- 状態：pending

### T-607 同意・録画インジケータ・保存画面
- 種類：ui
- やること：`#consent*`・`#record-indicator*`・`#save-*` を `.tk-panel` ベースに。同意のダイアログは丁寧な言い回しの見た目（アーチの上部、金の見出し）。録画インジケータは小さく目立ちすぎない。保存画面のダウンロードボタンは主ボタン。`record.css` を編集
- 触ってよいファイル：`web/src/styles/record.css`、`web/index.html`（`#consent*`・`#record-indicator*`・`#save-*` ブロックだけ）
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。`recordScreens.test.ts` を変更せずに通る
- 見た目の条件：同意ダイアログ・同意結果・録画インジケータ・保存画面を 1280px と 375px で
- 依存：T-603
- 状態：pending

### T-608 docs 更新
- 種類：logic
- やること：`docs/SPEC.md` の 8 章に M6 の行を足す（完了条件：全画面が `docs/ui-design.md` の雰囲気でそろい、1280px・375px で崩れない）。`docs/TECH.md` のディレクトリ構成に `web/src/styles/` と `ui/flowerColors.ts` を足し、CSS の置き場・トークンの使い方・フォントの読み込み方を短く書く。9 章の未決事項に「SP（夜）テーマ」「3D の花との連動」を足す
- 触ってよいファイル：`docs/SPEC.md`、`docs/TECH.md`、`docs/wiki/*`（関係する所だけ）
- 完成の条件：`npm run lint` が通る。TECH の記述が実際のファイル名と一致する（`ls web/src/styles` と照合）
- 依存：T-604、T-605、T-606、T-607
- 状態：pending
