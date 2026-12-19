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
- 規模：全パーツ合計で約 2.0 万三角形・約 1.1MB（上限 1.5MB）

## リグとアニメーション（Issue #14・入場演出）

OP でゲストが歩いて入場するため、`guest-parts.glb` に骨とクリップを足す。**叩き台**で、A1（Blender）の判断で変わった点は A1 が追記する。

- Armature は 1 つ。ボーン：`Hips` > `Spine` > `Neck` > `Head`、`Hips` > `Thigh.L/R` > `Shin.L/R` > `Foot.L/R`、`Spine` > `UpperArm.L/R` > `Forearm.L/R`（手ボーンの有無は A1 が判断）
- 既存ノード名（`Neck`・`Head`・`FaceAnchor`・`Hair_*`・`HeadAcc_*`・`EarAcc_*`・`FaceAcc_*` …）は名前と親子関係をそのまま守る。`Neck`・`Head` はボーンになる
- `Torso`・`Body`・`Top_*`・`Bottom` はスキンメッシュ。体型の X・Z スケールが効くこと（効かなければ適用方法を A1 が決めて追記）
- `HandAcc_*` は歩行中の扱い（手ボーンへ付け替え or 歩行中は隠す）を A1 が決める
- クリップ名：`Walk`（ループ）・`SitDown`（立ち→着席、1 回）・`Seated`（座りの待機）。レストポーズは座り姿勢のままか立ち姿勢かを A1 が決める
- 検証は不足ボーン・不足クリップもまとめてエラーにする。glb が無い・アニメの無い glb は仮パーツの簡易表現（移動＋少し上下に揺れる）にフォールバックし、約束違反は起動を止める
- アニメは `AnimationMixer.setTime` で毎フレーム動かす（`update(delta)` は使わない）。OP の経過時間から決まるので、通信を増やさずに両端末で同じ見た目になる

### 入場タイムライン（`web/src/show/guestEntrance.ts` の定数に集約）

座標は glTF（+Z がカメラ側）。時刻は OP の経過時間。

| 項目 | 値 |
|---|---|
| 袖（画面左の外） | x≈-3.4、z=1.0 |
| 経路 | +X へ歩き、ガラステーブル（実測：中心 x=-1.25・z=0.28、幅 1.3m、-6° 回転）の手前（z=1.0）を通り、(-0.4, 1.0) → (-0.4, -0.3) → 座面 `SEAT_LAYOUT.guest` へ。速さは約 0.42m/s（15.0s ちょうどに着く値）。y は座面高さ固定なので、Walk の足下げは A2 のクリップが持つ |
| 入場開始 | 3.0s |
| 着席動作（`SitDown`）開始 | 15.0s |
| 着席完了 | 18.0s（以降は `Seated`、自動カメラ切り替えへ戻る） |

紹介の台本（`buildOpeningScript`）の時刻は変えず、入場と並行で進める。司会は座ったまま（司会のリグは入れない）。
