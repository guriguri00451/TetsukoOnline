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
| `Top_<id>` | `Torso` | 服（`tshirt`・`shirt`・`sweater`・`jacket`） |
| `Neck` > `Head` > `FaceAnchor` | ルート | `avatar.glb` と同じ。`Neck` は `Torso` の子にしない |
| `Hair_<id>` | `Head` | 髪（`short`・`bob`・`long`・`ponytail`・`curly`・`bald`）。顔の窓を開ける |
| `HeadAcc_<id>` | `Head` | 帽子類（`cap`・`beanie`・`ribbon`）。全髪型の上に乗る 1 種類 |
| `EarAcc_<id>` | `Head` | イヤリング（`hoop`・`stud`） |
| `FaceAcc_<id>` | `FaceAnchor` | メガネ（`round_glasses`・`square_glasses`）。canonical face の cm 座標で置く |
| `Bottom` | `Torso` | ズボン・靴。**約束の外の追加ノード**（固定色・検証の対象外） |

- 色を差し替えるマテリアルは `Hair`・`TopMain`・`Skin` の 3 つ。ほかは固定色
- 検証（`validateGuestParts`）は不足ノード名・不足マテリアル名をまとめて並べたエラーにする。無い（404・`glTF` で始まらない）ときだけ仮パーツで動き、壊れている・約束違反のときは起動を止める（`avatar.glb` と同じ方針）
- 複製したらマテリアルも複製する（`SkeletonUtils.clone` はマテリアルを共有するため）
- 見た目の保存は localStorage の `tetsuko-online.guestLook.v1`。読むときも同じ zod スキーマで検証し、壊れていれば既定値
- 規模：全パーツ合計で約 1.2 万三角形・685KB（徹子 V3 と同程度）
