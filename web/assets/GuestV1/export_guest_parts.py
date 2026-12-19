"""guest_parts.blend を、ゲスト着せ替えパーツの約束（PLAN.md「設計の要点」）に合わせて
web/public/models/guest-parts.glb へ書き出す。ノード名は shared/src/guestLook.ts の ID と一致している。

使い方（リポジトリのルートで）:
  /Applications/Blender.app/Contents/MacOS/Blender -b web/assets/GuestV1/guest_parts.blend \
    --python web/assets/GuestV1/export_guest_parts.py

開いた .blend は保存しない（親子付け・縮小をするため）。階層：
  Guest（ルート）
  ├─ Torso（X・Z だけ体型でスケールされる）… Body / Bottom / Top_<id> / HandAcc_<id>
  └─ Neck > Head … Hair_<id>（extras: hatLift）/ HeadAcc_<id> / EarAcc_<id>
                     └─ FaceAnchor … FaceAcc_<id>（canonical face の cm 座標のまま）
"""
import re

import bpy
from mathutils import Vector

OUTPUT_PATH = "web/public/models/guest-parts.glb"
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

TORSO_CHILD_PATTERN = re.compile(r"^(Body|Bottom|Top_|HandAcc_)")
HEAD_CHILD_PATTERN = re.compile(r"^(Hair_|HeadAcc_|EarAcc_)")
FACE_CHILD_PATTERN = re.compile(r"^FaceAcc_")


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


def main():
    # 作業用のコレクション以外（ライト・カメラ・初期キューブなど）は書き出さない
    keep = bpy.data.collections[COLLECTION]
    for obj in list(bpy.data.objects):
        if obj.name not in keep.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    root = add_empty("Guest", (0, 0, 0), None)
    torso = add_empty("Torso", TORSO_PIVOT, root)
    neck = add_empty("Neck", NECK_PIVOT, root)
    head = add_empty("Head", HEAD_PIVOT, neck)
    anchor = add_empty("FaceAnchor", FACE_ANCHOR_POSITION, head, FACE_ANCHOR_SCALE)
    bpy.context.view_layer.update()

    for mesh in meshes:
        if FACE_CHILD_PATTERN.match(mesh.name):
            # 頂点が FaceAnchor のローカル座標で作ってあるので、逆行列は入れずそのまま子にする
            attach(mesh, anchor, keep_world=False)
        elif HEAD_CHILD_PATTERN.match(mesh.name):
            attach(mesh, head)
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
        export_extras=True,  # Hair_* のカスタムプロパティ hatLift が extras（three.js では userData.hatLift）になる
    )
    print(f"exported {OUTPUT_PATH}: {len(meshes)} meshes")


main()
