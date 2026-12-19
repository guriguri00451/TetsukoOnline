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
