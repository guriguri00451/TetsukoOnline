"""guest_parts.blend を、ゲスト着せ替えパーツの約束（PLAN.md「設計の要点」）に合わせて
web/public/models/guest-parts.glb へ書き出す。ノード名は shared/src/guestLook.ts の ID と一致している。

使い方（リポジトリのルートで）:
  /Applications/Blender.app/Contents/MacOS/Blender -b web/assets/GuestV1/guest_parts.blend \
    --python web/assets/GuestV1/export_guest_parts.py

開いた .blend は保存しない（親子付け・縮小をするため）。Armature とウェイトは rig_guest_parts.py で .blend に入れてある。階層：
  Guest（ルート）
  ├─ Torso（空。スキンメッシュの入れ物）… Body / Bottom / Top_<id>（スキンメッシュ）
  └─ Armature（体型・身長はこのノードのスケールで表す）
       └─ Hips > Spine > Neck > Head（ボーン。Neck・Head も glb のノードになる）
            │            └─ UpperArm_L/R > Forearm_L/R … HandAcc_<id>（腕と一緒に動く）
            │  Hips > Thigh_L/R > Shin_L/R > Foot_L/R
            └─ Head … Hair_<id>（extras: hatLift）/ HeadAcc_<id> / EarAcc_<id> / FaceAnchor > FaceAcc_<id>
"""
import json
import os
import re
import struct

import bpy
from mathutils import Matrix, Vector

# 確認用に別の場所へ出すときは GUEST_GLB_OUT を指定する（本番の glb を上書きしないため）
OUTPUT_PATH = os.environ.get("GUEST_GLB_OUT", "web/public/models/guest-parts.glb")
COLLECTION = "GuestV1"

# 以下 4 つは export_avatar.py（徹子）と同じ値。並べたとき同じ大きさ・同じ顔の位置になる
SEAT_ORIGIN = Vector((0.0, -0.02, 0.44))
MODEL_SCALE = 0.55
NECK_PIVOT = Vector((0.0, -0.03, 1.05))
HEAD_PIVOT = Vector((0.0, -0.03, 1.20))
FACE_ANCHOR_POSITION = Vector((0.0, -0.28, 1.23))
FACE_ANCHOR_SCALE = (0.052, 0.045, 0.045)
# Torso の中心軸（座面の中心）。体型の X・Z スケールはここを軸にかかる
TORSO_PIVOT = Vector((0.0, -0.02, 0.0))

TORSO_CHILD_PATTERN = re.compile(r"^(Body|Bottom|Top_)")
HAND_ACC_PATTERN = re.compile(r"^HandAcc_")
# 手に持つ小物は膝の上で組んだ手の位置に作ってある。手ボーンは無いので前腕（右）に付け、歩く・座る動きに追従させる
HAND_ACC_BONE = "Forearm_R"
HEAD_CHILD_PATTERN = re.compile(r"^(Hair_|HeadAcc_|EarAcc_)")
FACE_CHILD_PATTERN = re.compile(r"^FaceAcc_")


def attach_to_bone(child, armature, bone_name):
    """ボーンの子にして、見た目の位置は変えない。Blender のボーン親は『ボーンの尻尾』が原点なので、その行列を逆行列に入れる"""
    bpy.context.view_layer.update()  # 作った直後の空は matrix_world が古く、単位行列のままになっている
    world = child.matrix_world.copy()
    child.parent = armature
    child.parent_type = "BONE"
    child.parent_bone = bone_name
    child.matrix_parent_inverse = Matrix.Identity(4)
    child.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    child.matrix_parent_inverse = child.matrix_world.inverted()
    child.matrix_basis = world
    bpy.context.view_layer.update()


def add_empty(name, world_position, parent, scale=(1.0, 1.0, 1.0)):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_size = 0.05
    empty.location = world_position
    empty.scale = scale
    bpy.context.scene.collection.objects.link(empty)
    attach(empty, parent)
    return empty


def attach(child, parent, keep_world=True):
    if parent is None:
        return
    child.parent = parent
    # 親の matrix_world は更新しないと古い値のまま。ずれた逆行列を入れると子の位置が親の分だけずれる
    bpy.context.view_layer.update()
    if keep_world:
        child.matrix_parent_inverse = parent.matrix_world.inverted()


def strip_scale_channels(path):
    """書き出された glb のアニメから scale のチャンネルを取り除く。

    エクスポータは scale を必ず出力するが、`Armature`・`Neck` のスケールは applyGuestLook が決める（契約文書）。
    クリップに scale が入ると毎フレーム 1 に戻されて体型・身長が効かなくなる。
    """
    with open(path, "rb") as file:
        data = file.read()
    json_length = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20 : 20 + json_length])
    for animation in gltf.get("animations", []):
        channels = [c for c in animation["channels"] if c["target"]["path"] != "scale"]
        used = sorted({c["sampler"] for c in channels})
        remap = {old: new for new, old in enumerate(used)}
        animation["samplers"] = [animation["samplers"][old] for old in used]
        for channel in channels:
            channel["sampler"] = remap[channel["sampler"]]
        animation["channels"] = channels
    new_json = json.dumps(gltf, separators=(",", ":")).encode()
    new_json += b" " * (-len(new_json) % 4)  # チャンクは 4 バイト境界
    rest = data[20 + json_length :]
    total = 12 + 8 + len(new_json) + len(rest)
    with open(path, "wb") as file:
        file.write(data[:8] + struct.pack("<I", total) + struct.pack("<I", len(new_json)) + data[16:20] + new_json + rest)


def main():
    # 作業用のコレクション以外（ライト・カメラ・初期キューブなど）は書き出さない
    keep = bpy.data.collections[COLLECTION]
    for obj in list(bpy.data.objects):
        if obj.name not in keep.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    root = add_empty("Guest", (0, 0, 0), None)
    torso = add_empty("Torso", TORSO_PIVOT, root)
    armature = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if armature is None:
        raise RuntimeError("Armature が無い。先に rig_guest_parts.py を実行して .blend を保存する")
    attach(armature, root)
    # Neck・Head はボーンがノードになる。ボーンの位置が従来の空と一致していることを確かめる
    for bone_name, pivot in (("Neck", NECK_PIVOT), ("Head", HEAD_PIVOT)):
        bone_head = armature.matrix_world @ armature.data.bones[bone_name].head_local
        if (bone_head - pivot).length > 1e-4:
            raise RuntimeError(f"{bone_name} ボーンの位置 {tuple(bone_head)} が約束の位置 {tuple(pivot)} とずれている")
    anchor = add_empty("FaceAnchor", FACE_ANCHOR_POSITION, None, FACE_ANCHOR_SCALE)
    attach_to_bone(anchor, armature, "Head")
    bpy.context.view_layer.update()

    for mesh in meshes:
        if FACE_CHILD_PATTERN.match(mesh.name):
            # 頂点が FaceAnchor のローカル座標で作ってあるので、逆行列は入れずそのまま子にする
            attach(mesh, anchor, keep_world=False)
        elif HEAD_CHILD_PATTERN.match(mesh.name):
            attach_to_bone(mesh, armature, "Head")
        elif HAND_ACC_PATTERN.match(mesh.name):
            attach_to_bone(mesh, armature, HAND_ACC_BONE)
        elif TORSO_CHILD_PATTERN.match(mesh.name):
            attach(mesh, torso)
        else:
            raise RuntimeError(f"どのノードの子にするか決まっていないメッシュ: {mesh.name}")

    # 親子付けが済んでから縮小・移動する（先にやると各ピボットの位置がずれる）
    root.scale = (MODEL_SCALE,) * 3
    root.location = -SEAT_ORIGIN * MODEL_SCALE
    bpy.context.view_layer.update()

    bpy.ops.export_scene.gltf(
        filepath=OUTPUT_PATH,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        # 全メッシュがフラットシェーディング（滑らかな面が無い）ので法線は出さない。GLTFLoader は法線が無いと
        # flatShading にするので見た目は同じで、リグの頂点データで増えた分（約 0.5MB）を相殺できる
        export_normals=False,
        # animate_guest_parts.py で作った Walk / SitDown / Seated を全部出す
        export_animations=True,
        export_animation_mode="ACTIONS",
        # 変化しないトラックを間引かれると、別クリップの最後の姿勢が残ってしまう（契約文書）ので間引かない
        export_optimize_animation_size=False,
        export_extras=True,  # Hair_* のカスタムプロパティ hatLift が extras（three.js では userData.hatLift）になる
    )
    strip_scale_channels(OUTPUT_PATH)
    print(f"exported {OUTPUT_PATH}: {len(meshes)} meshes")


main()
