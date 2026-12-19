# PLAN — M5.5「ゲストのネタパーツ」

目的：M5 のゲスト着せ替えは、シルエットが似ていて隣の徹子に絵で負ける。**顔は本人の実写・体はデフォルメ**のギャップを笑いにするため、パーツを「ネタ寄り」に入れ替える。仕組み（1 つの glb・表示の切り替え・色の差し替え・`guest:look`）は M5 のまま。M5 の計画は git 履歴（`1096c0c` 時点の PLAN.md）を参照。

- 統合用ブランチ：`orch/m5-neta`（`orch/m5` の `1096c0c` から）
- 範囲外：首・胸の小物（たすき等）／イヤリングの変更／ポーズ・アニメーションの変更／パーツのサムネイル画像

## 決まったこと（2026-12-19 人間の回答）
1. 足すのは「ネタ髪型」「肩書き系の衣装」「手に持つ小物（新しい枠）と帽子のネタ化」
2. テイストは**ネタ全振り**。普通のパーツは各カテゴリ 1 つだけ残す
3. 既存の ID は消して入れ替えてよい（公開前なので互換性は気にしない）。保存キーは `tetsuko-online.guestLook.v1` のまま。古い保存値はスキーマで弾かれて既定値に戻る（今の `loadGuestLook` の挙動）

## カタログ（`shared/src/guestLook.ts`。全タスクの前提）

| 枠 | ID（表示名） | 備考 |
|---|---|---|
| 髪型 `hair` | `short`（ふつう）・`afro`（アフロ）・`regent`（リーゼント）・`chonmage`（ちょんまげ）・`mohawk`（モヒカン）・`moriage`（盛り髪）・`bald`（スキンヘッド） | 7。既定は `short`。アフロは徹子の髪に張り合う大きさ |
| 髪色 | 今の 8 色＋`#e0609c`（ピンク）・`#58b86a`（緑） | 10 |
| 服 `top` | `tshirt`（Tシャツ）・`labcoat`（白衣）・`happi`（法被）・`montsuki`（紋付き）・`jersey`（ジャージ）・`tuxedo`（タキシード）・`spacesuit`（宇宙服） | 7。既定は `tshirt`。`TopMain` が服の本体（白衣なら白衣、タキシードなら上着）。蝶ネクタイ・紋・法被の襟・ジャージのライン・宇宙服の金具は固定色 |
| 帽子類 `headAcc` | `silkhat`（シルクハット）・`crown`（王冠）・`hardhat`（工事ヘルメット）・`catears`（ネコ耳）・`partyhat`（パーティー帽） | 5＋`none` |
| メガネ `faceAcc` | `round_glasses`（丸メガネ）・`hana_megane`（鼻メガネ）・`star_sunglasses`（星形サングラス） | 3＋`none`。鼻メガネの鼻・ひげは顔の映像の前に出る |
| イヤリング `earAcc` | 変更なし（`hoop`・`stud`） | |
| 手に持つもの `handAcc`（**新しい枠**） | `bouquet`（花束）・`sensu`（扇子）・`mic`（マイク）・`temiyage`（菓子折り）・`bear`（くまのぬいぐるみ） | 5＋`none`。既定は `none` |

## 設計の要点（M5 からの差分）

- **`HandAcc_<id>` は `Torso` の子**。膝の上で組んだ手の位置に置く。体型（`Torso` の X・Z スケール）で手と一緒に動くようにするため。体型による多少の潰れは許容
- **帽子の高さは髪型ごとに変える**：各 `Hair_<id>` ノードに glTF の extras `hatLift`（数値・m・`Head` のローカルで上方向）を持たせる。Blender ではオブジェクトのカスタムプロパティ `hatLift` にして、書き出しで extras を出す（three.js では `userData.hatLift`）。`applyGuestLook` は、表示中の髪の `hatLift`（無ければ 0）だけ帽子類のノード全部を上へずらす。何回呼んでも同じ結果になるよう、元の位置からの差で付ける。モヒカン・ちょんまげの上に帽子がちょこんと乗るのはネタとして許容
- 帽子類の大きさは `short` に合わせる（アフロ・盛り髪の上では小さく乗る。これもネタとして許容）
- `GuestLook` に `handAcc: HandAccId | 'none'` を足す。`randomGuestLook` も `handAcc` を `pickOrNone` で選ぶ（順序は既存の最後に足す）
- 新しい glb（T-554）が入るまで、統合用ブランチでは**今の `guest-parts.glb` がノード不足のエラーになる**（ID が変わるため）。途中の確認は仮パーツで行う（glb を一時的に退けて起動）

## 依存関係

```
T-551（カタログ＋組み立て＋UI） ─┐
T-552（髪＋帽子）→ T-553（メガネ＋手）→ T-554（服＋書き出し）─┴→ T-555（docs）
```

T-551 と T-552 は触るファイルが重ならないので同時に振る（2 体）。Blender は 1 つしか無いので T-552〜T-554 は順番に 1 体ずつ。

---

### T-551 カタログ・組み立て・画面の更新（shared・studio・ui）
- 種類：logic
- やること：
  - `shared/src/guestLook.ts`：上の「カタログ」に合わせて ID・表示名・髪色を更新し、`HAND_ACC_IDS`・`HandAccId`・`HAND_ACC_LABELS`・スキーマの `handAcc`・既定値・`randomGuestLook` を足す
  - `web/src/studio/guestAvatar.ts`：`HandAcc_<id>`（`Torso` の子）を必須ノードと `applyGuestLook` に足す。`hatLift` の反映（設計の要点）。仮パーツ（`createPlaceholderGuestParts`）も新しい ID 全部に作り直す（箱・球・円柱で、髪型ごとに形が違うと分かれば十分。仮の髪にも `userData.hatLift` を入れる）
  - `web/src/ui/lookEditor.ts`：アクセサリーのタブに「手に持つもの」（`handAcc`）を足す
  - 消した ID を使っているテストを新しい ID に直す（テストを消したり条件をゆるめたりはしない）
- 触ってよいファイル：`shared/src/guestLook.ts`・`guestLook.test.ts`・`protocol.test.ts`、`web/src/studio/guestAvatar.ts`・`guestAvatar.test.ts`、`web/src/ui/lookEditor.ts`・`lookEditor.test.ts`、`web/src/app/lookStorage.test.ts`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。テストに：`handAcc` 無しの古い形はスキーマで弾かれる／`HandAcc_*` が 1 つでも無い glb は不足名入りのエラー／`HandAcc_*` は `Torso` の子／`applyGuestLook` を髪型を変えて 2 回呼ぶと、帽子のずれは後の髪の `hatLift` だけになる（足し算にならない）／`'none'` で手の小物が全部消える／エディタで手の小物を選ぶと `onChange` の look に入る
- 依存：なし
- 状態：ready

### T-552 ネタ髪型と帽子類（Blender MCP）
- 種類：asset
- やること：
  - `web/assets/GuestV1/build_guest_parts.py` の髪型と帽子類を「カタログ」の ID に入れ替える（消す ID の関数は消す）。作風は今と同じ（徹子 V3 と同じローポリ・フラットシェーディング）。**正面のシルエットだけで髪型が見分けられること**を優先する。顔の窓（今の髪と同じ寸法）は全部の髪で開けておく
  - 各髪オブジェクトにカスタムプロパティ `hatLift` を付け、`export_guest_parts.py` で extras が出るようにする（帽子類を `short` の位置からどれだけ上げれば髪に乗るか）
  - `guest_parts.blend` を作り直し、`render_preview.py` で `preview_all.jpg` を出し直す（服・メガネ・手の小物はまだ古いままでよい）
  - **glb はまだ書き出さない**（T-554 でまとめて書き出す）
- 触ってよいファイル：`web/assets/GuestV1/**`（`web/public/models/guest-parts.glb` は触らない）
- 完成の条件：README のコマンドで .blend が作り直せる。`preview_all.jpg` で 7 種の髪型と 5 種の帽子類が見え、帽子は各髪の上に乗っている（指示役が画像を見て判断）
- 依存：なし（ID は上のカタログで確定済み）
- 状態：ready

### T-553 ネタメガネと手に持つもの（Blender MCP）
- 種類：asset
- やること：
  - メガネを「カタログ」の ID に入れ替える（`FaceAnchor` のローカル座標・canonical face の cm。今の `glasses_common` の流儀に合わせる）。鼻メガネの鼻・ひげは顔の前に出す
  - `HandAcc_<id>` を 5 種作る（親は `Torso`。膝の上で組んだ手に持たせる。マイクは立てて持つ、扇子は開いた状態など、正面のバストアップで何を持っているか分かる大きさ・向き）。`export_guest_parts.py` の階層組みにも足す
  - `.blend` と `preview_all.jpg` を出し直す。glb はまだ書き出さない
- 触ってよいファイル：`web/assets/GuestV1/**`（glb は触らない）
- 完成の条件：README のコマンドで .blend が作り直せる。`preview_all.jpg` で 3 種のメガネと 5 種の手の小物が見分けられ、手の小物が手からはみ出しすぎていない（指示役が画像を見て判断）
- 依存：T-552
- 状態：pending

### T-554 肩書き系の衣装と glb の書き出し（Blender MCP）
- 種類：asset
- やること：
  - 服を「カタログ」の ID に入れ替える。色を変える部分は `TopMain`、それ以外は固定色のマテリアル。正面のバストアップで何の衣装か分かること（白衣の襟と胸ポケット、法被の襟の帯、紋付きの紋、ジャージの白いライン、タキシードの蝶ネクタイ、宇宙服の首のリング）
  - `export_guest_parts.py` で `web/public/models/guest-parts.glb` を書き出す。T-502 と同じく、実 glb を一時テストで `loadGuestPartsTemplate`＋`createGuestAvatarFactory`＋`applyGuestLook` に通して確認する（一時テストは消す）。`hatLift` が `userData` に入っていることもそこで確認
  - `preview_all.jpg`・`preview_front.jpg`・`preview_three_quarter.jpg` を出し直し、README の数（三角形数・ファイルサイズ）を更新
- 触ってよいファイル：`web/assets/GuestV1/**`、`web/public/models/guest-parts.glb`
- 完成の条件：`npm run lint && npm run typecheck && npm test && npm run build` が通る。一時テストで全 ID のノードがそろっている。glb は 1.5MB 以内
- 見た目の条件：指示役が `preview_all.jpg` で 7 種の服が見分けられるか判断。人間が確認：`/` のゲストのプレビューで各パーツを切り替える／寄りのカメラで帽子・手の小物が切れない／鼻メガネが顔の映像に合っている
- 依存：T-553、T-551（一時テストに新しい `guestAvatar.ts` が要る）
- 状態：pending

### T-555 docs 更新
- 種類：docs
- やること：TECH 8.3 のカタログの数、wiki の `tech/guest-parts-contract.md`（`HandAcc_*`・`hatLift`）、`spec/studio-and-avatar.md`、`milestones/roadmap.md`（M5.5・T-551〜T-555）、`log.md`、SPEC 8 章の表に M5.5 の行
- 触ってよいファイル：`docs/**`
- 完成の条件：`npm run lint` が通る。`grep -rn "cap\|beanie\|square_glasses\|sweater" docs/` で古い ID が残っていない
- 依存：T-554
- 状態：pending
