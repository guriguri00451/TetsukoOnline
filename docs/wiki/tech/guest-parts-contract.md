---
type: Protocol
title: 着せ替えパーツの約束
description: ゲストの着せ替えパーツ guest-parts.glb とコードの間の取り決め（ノード名・マテリアル名・検証・保存）。
tags: [avatar, gltf, blender, guest-look]
sources:
  - resource: docs/TECH.md
    id: tech83
    title: TECH 8.3 章
  - resource: web/assets/GuestV1/README.md
    id: guestv1
    title: GuestV1 README
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-19T00:00:00Z }
---

[ノード名の約束](/tech/avatar-node-contract.md)（`avatar.glb`）のゲスト版。ここが詳細の置き場で、仕様側は [スタジオとアバターの見え方](/spec/studio-and-avatar.md)。

- 置き場所は `web/public/models/guest-parts.glb`（固定パス）。原点は座面・m・Y-up。ソースは `web/assets/GuestV1/`（`build_guest_parts.py` で作り、`export_guest_parts.py` で書き出す）
- ID は `shared/src/guestLook.ts` のカタログと完全に一致させる。カタログの ID 1 つにつき、対応するノードが 1 つ要る

| ノード | 親 | 中身 |
|---|---|---|
| `Torso` | ルート | 胴体。体型は X・Z スケール（Y は変えない） |
| `Body` | `Torso` | 首・手など肌の出る部分 |
| `Top_<id>` | `Torso` | 服（`tshirt`・`labcoat`・`happi`・`montsuki`・`jersey`・`tuxedo`・`spacesuit`） |
| `Neck` > `Head` > `FaceAnchor` | ルート | `avatar.glb` と同じ。`Neck` は `Torso` の子にしない |
| `Hair_<id>` | `Head` | 髪（`short`・`afro`・`regent`・`chonmage`・`mohawk`・`moriage`・`bald`）。顔の窓を開ける。glTF の extras `hatLift` を持つ（下） |
| `HeadAcc_<id>` | `Head` | 帽子類（`silkhat`・`crown`・`hardhat`・`catears`・`partyhat`）。`short` に合わせた 1 種類 |
| `EarAcc_<id>` | `Head` | イヤリング（`hoop`・`stud`） |
| `FaceAcc_<id>` | `FaceAnchor` | メガネ（`round_glasses`・`hana_megane`・`star_sunglasses`）。canonical face の cm 座標で置く。鼻メガネの鼻・ひげは顔の映像の前に出す |
| `HandAcc_<id>` | `Torso` | 手に持つもの（`bouquet`・`sensu`・`mic`・`temiyage`・`bear`）。膝の上で組んだ手の位置に置く。`Torso` の子なので体型（X・Z スケール）と一緒に動く |
| `Bottom` | `Torso` | ズボン・靴。**約束の外の追加ノード**（固定色・検証の対象外） |

- **`hatLift`**：`Hair_<id>` の extras（Blender ではカスタムプロパティ、three.js では `userData.hatLift`）。`Head` ローカルで上方向の m。`applyGuestLook` は表示中の髪の `hatLift`（無い・数値でないときは 0）だけ `HeadAcc_*` 全部を元の位置から上へずらす。元の位置からの差で付けるので何回呼んでも足し算にならない。仮パーツの髪にも同じく持たせてある。値は髪ごと（`afro` 0.5・`regent` 0.4・`chonmage` 0.4・`mohawk` 0.55・`moriage` 1.05・`short`/`bald` 0）
- 色を差し替えるマテリアルは `Hair`・`TopMain`・`Skin` の 3 つ。ほかは固定色
- 検証（`validateGuestParts`）は不足ノード名・不足マテリアル名をまとめて並べたエラーにする。無い（404・`glTF` で始まらない）ときだけ仮パーツで動き、壊れている・約束違反のときは起動を止める（`avatar.glb` と同じ方針）
- 複製したらマテリアルも複製する（`SkeletonUtils.clone` はマテリアルを共有するため）
- 見た目の保存は localStorage の `tetsuko-online.guestLook.v1`（M5.5 でも変えない）。読むときも同じ zod スキーマで検証し、壊れていれば既定値。`handAcc` の無い M5 当時の保存値もここで弾かれて既定値に戻る
- 規模：全パーツ合計で約 2.0 万三角形・約 0.53MB（上限 1.5MB）。法線を出さず（全面フラットシェーディングで、`GLTFLoader` が flatShading にする）頂点が共有されるため、リグとクリップが入っても 1.1MB から減った

## リグとアニメーション（Issue #14・入場演出）

OP でゲストが歩いて入場するため、`guest-parts.glb` に骨とクリップを足す。A1（Blender）で確定した判断を末尾の「A1 で確定したこと」にまとめた。

- Armature は 1 つ。ボーン：`Hips` > `Spine` > `Neck` > `Head`、`Hips` > `Thigh_L/R` > `Shin_L/R` > `Foot_L/R`、`Spine` > `UpperArm_L/R` > `Forearm_L/R`（手ボーンは無し）
- 既存ノード名（`Neck`・`Head`・`FaceAnchor`・`Hair_*`・`HeadAcc_*`・`EarAcc_*`・`FaceAcc_*` …）は名前と親子関係をそのまま守る。`Neck`・`Head` はボーンになる
- `Body`・`Top_*`・`Bottom` はスキンメッシュ（`Torso` は空ノードのままで、その子）。体型・身長の適用方法は下の「A1 で確定したこと」
- クリップ名：`Walk`（ループ）・`SitDown`（立ち→着席、1 回）・`Seated`（座りの待機）
- 検証は不足ボーン・不足クリップもまとめてエラーにする。glb が無い・アニメの無い glb は仮パーツの簡易表現（移動＋少し上下に揺れる）にフォールバックし、約束違反は起動を止める
- アニメは `AnimationMixer.setTime` で毎フレーム動かす（`update(delta)` は使わない）。OP の経過時間から決まるので、通信を増やさずに両端末で同じ見た目になる

### A1 で確定したこと

1. **手ボーンは無し**。手は前腕の先に付いた剛体の塊（ミトン形）で、前腕ボーンと一緒に動く。5 本指の動きは要らない
2. **レストポーズは座り姿勢のまま**。メッシュを作った姿勢で、ウェイトもこの姿勢で塗った。`Seated` はレストポーズそのもの。`Walk`・`SitDown` は A2 がボーンの回転と `Hips` の位置で立ち姿勢へ動かす（腿の回転が大きいので、ねじれて見えたら A2 でウェイトを直す）
3. **`HandAcc_*` は `Forearm_R` ボーンの子**（親が `Torso` から変わる。ノード名は同じ）。手元の位置は変えず、歩行中も腕と一緒に動く。隠す処理は要らない
4. **体型・身長のスケール**：`Torso` ノードにスケールを掛けても**スキンメッシュには効かない**（glTF ではスキンメッシュ自身のノード変換が無視され、骨の姿勢だけで決まる）。代わりに **`Armature` ノードに `(buildScale, heightScale, buildScale)` を掛ける**。`Armature` の原点は床（`Torso` と同じ軸）なので、足は床に付いたまま伸び縮みする。three.js で実測し、`Top_tshirt` の幅が 1.12 倍になることを確認した
5. 頭が潰れないよう、`Neck` ボーンに **`Armature` の逆スケール `(1/build, 1/height, 1/build)`** を掛ける。レスト姿勢では頭の見た目は等倍のまま、胴・脚・腕だけが体型に従う（`Spine` が大きく傾く間だけ頭に軽いせん断が出るので、`SitDown` の前傾は小さめに）
6. **ボーン名は `_L`/`_R`**（`.` は three.js がノード名から消すため `Thigh.L` では引けない）。ボーンのレスト回転は全て単位で、ローカルの +Y が上。`Head` の子（`Hair_*` など）を `position.y` で上げる `hatLift` はそのまま使える
7. クリップは **スケールのトラックを持たせない**（`Armature`・`Neck` のスケールをコードが決めるため）。回転と `Hips` の位置だけにする

`applyGuestLook` への影響（B1・E1 が直す）：`Torso.scale` と `HandAcc_*` の `1/heightScale` 補正をやめ、`Armature.scale` と `Neck_bone.scale` に置き換える。`Neck.position.y` と `Head.position.y` を身長比で動かしていた処理は、`Armature` のスケールが位置にも掛かるので `Neck` の分は不要（二重になる）。`Head.position.y`（Neck からの差）は従来どおり身長比で動かしてよい。glb にリグが無い・仮パーツのときは従来の `Torso` スケールのまま。

### A2 で確定したこと（クリップ）

- **`Walk` 2.0s（ループ）**：6 周期ちょうどで入場の歩行 12 秒になる。振り幅 ±25°・周期 2.0s は `WALK_SPEED_MPS`≈0.42m/s の歩幅に合わせてあり、足の滑りはほぼ出ない。位相 0 は左足が前の両脚支持。`SitDown` の始端と同じ姿勢なので、歩き終わりの 12.0s（位相 0）でつながる
- **`SitDown` 3.0s（1 回）**：0〜0.7s で足を揃えて立ち、〜2.8s で前傾しながら腰を後ろ・下へ（足は座りの足の位置から動かさない）、〜3.0s で腕を膝の上へ。終端はレストと一致（検証済み）。three.js は `time = duration` で先頭へ戻るので、終端を見るなら `LoopOnce`＋`clampWhenFinished` を使う
- **`Seated` 4.0s（ループ）**：レスト＋背骨 ±0.9° の呼吸
- 全クリップに全ボーン（`Hips`・`Spine`・`Neck`・脚・腕の 13 本。`Head` は無し）の回転と `Hips` の位置のトラックがある。キーの無いボーンが別クリップの最後の姿勢を残さないため。`Head` は頭の向きをコードが決めるので持たない。スケールのトラックは書き出し後に取り除いてある（`Armature`・`Neck` のスケールをクリップが上書きしないため）
- `Hips` の位置は「立った高さ」と「正面方向へ 0.47（Blender 単位、ルート縮尺前）」を持つ。歩行中は足が床に付き、入場の y（座面高さ固定）のままでよい。`SitDown` の終端で 0（座面）に戻る
- ソースは `animate_guest_parts.py`（.blend に Action として保存済み）。書き出しは `GUEST_GLB_OUT` を省略すると `web/public/models/guest-parts.glb` を上書きする

### ウェイトの方針（A4）

`rig_guest_parts.py` が位置だけから決める（手塗りなし・何回実行しても同じ）。影響する骨は頂点あたり最大 3 本（glTF の上限 4 本以内）で、左右の腕・脚の混在は無し（腰の左右の腿だけ中央で混ざる）。体と服で同じ位置の頂点は同じウェイトになる。
- 関節（肩・肘・手首側・腰・膝・足首・首）は、骨の向きの二等分面をまたぐ幅（0.04〜0.07m）でなめらかに切り替える
- ズボンの腰のふくらみと服の裾は座り姿勢で膝の上に広がる板なので、前側ほど腿の骨に付け、立つと腿と一緒に垂れる。後ろ側は Hips のまま（コートの背中側の裾は立つと腰から水平に張り出して見える）
- ポケット・ボタン・カフス・手・肘の球・小さなラペルなど小さな独立パーツ（対角 0.3m 未満）は重心のウェイトを共有して 1 つの塊として動く
- 腕の骨に付くのは、腕の骨のすぐそばにある袖・カフス・肌だけ。座りで前腕の先が重なる胸のラペルや襟は腕に付けない

### 入場タイムライン（`web/src/show/guestEntrance.ts` の定数に集約）

座標は glTF（+Z がカメラ側）。時刻は OP の経過時間。

| 項目 | 値 |
|---|---|
| 袖（画面左の外） | x≈-3.4、z=1.0 |
| 経路 | +X へ歩き、ガラステーブル（実測：中心 x=-1.25・z=0.28、幅 1.3m、-6° 回転）の手前（z=1.0）を通り、(-0.4, 1.0) → (-0.4, -0.3) → 座面 `SEAT_LAYOUT.guest` へ。速さは約 0.42m/s（15.0s ちょうどに着く値。拡大率が変わっても動かさない）。y は座面高さ固定なので、Walk の足下げは A2 のクリップが持つ |
| 入場開始 | 3.0s |
| 着席動作（`SitDown`）開始 | 15.0s |
| 着席完了 | 18.0s（以降は `Seated`、自動カメラ切り替えへ戻る） |

紹介の台本（`buildOpeningScript`）の時刻は変えず、入場と並行で進める。司会は座ったまま（司会のリグは入れない）。

### main 統合後の補足（アバター 1.3 倍・カウントダウン・縦画面）

- **Walk の再生速度**：ゲストは `GUEST_AVATAR_SCALE`（1.3）で拡大するので、1 周期（2.0s）の歩幅も 1.3 倍（0.84 → 約 1.09m）になる。時刻と速さ（約 0.42m/s）は変えず、再生を `WALK_CLIP_RATE`（≈1/1.3）に落として「歩幅 × 再生速度 ÷ 周期 ＝ 進む速さ」を保つ（足が滑らない）。歩き終わり（15.0s）が周期の頭に着くよう、入場開始の位相をずらす（`WALK_PHASE_OFFSET_SEC`。開始は画面外なので見えない）
- **カウントダウン**：OP の経過時間は `opening` パートの経過時間のまま。OP の前のカウントダウン中、ゲストは袖で待つ（非表示）。`ShowRunner` が `entrance.update(null, true)` を渡し、OP が始まると入場が始まる。この間は音声レベルによるカット切り替えも止める（空の席を映さない）
- **カメラパスと録画・縦画面**：パスは画面（`camera`）と録画（`recordCamera`、常に 16:9）の両方に当たる。縦画面の画面表示だけ、`toPortraitPath` で作った縦用のパス（始点は縦の引き・終点は縦のゲストの寄り、中間は横の画角に合わせて注視点から遠ざける）を使う。縦画面の小窓（PiP）はゲスト席の分だけ、パスの間は出さない
