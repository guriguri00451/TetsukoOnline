"""tetsuko.blend を docs/wiki/tech/avatar-node-contract.md の約束に合わせて web/public/models/avatar.glb へ書き出す。

使い方（リポジトリのルートで）:
  /Applications/Blender.app/Contents/MacOS/Blender -b web/assets/TetsukoV3/tetsuko.blend \
    --python web/assets/TetsukoV3/export_avatar.py

開いた .blend は保存しない（オブジェクトを消してから書き出すため）。
"""
import re
import bpy
from mathutils import Matrix, Vector

OUTPUT_PATH = "web/public/models/avatar.glb"

# 座面（chair_seat_cushion の上面 z=0.44、中心 y=-0.02）を原点にする。約束は「原点は座面」
SEAT_ORIGIN = Vector((0.0, -0.02, 0.44))
# スタジオのカメラ・席の間隔は座って頭頂まで約 0.8m の仮モデル基準。V3 は座面から頭頂 1.52m あるので縮める
MODEL_SCALE = 0.55
# 回転の支点（Blender 座標・m）。首の付け根と、頭（耳の高さ）の中心
NECK_PIVOT = Vector((0.0, -0.03, 1.05))
HEAD_PIVOT = Vector((0.0, -0.03, 1.20))
# 髪の殻は前面が開いていて、そこへカメラ映像の顔メッシュ（cm 単位）を載せる。窓の幅は約 0.5m
FACE_ANCHOR_POSITION = Vector((0.0, -0.28, 1.23))
# 横（X）だけ広げる。縦横比は顔メッシュの形ではなく見た目で決めた値
FACE_ANCHOR_SCALE = (0.052, 0.045, 0.045)

# 髪だけ HEAD_PIVOT を中心に拡大する（耳・イヤリング・顔メッシュは動かさない）
HAIR_SCALE = 1.15 * 1.15  # 元の 1.3225 倍（2 回に分けて頼まれた分の累計）
HAIR_PATTERN = re.compile(r"^(hair_|bun_)")

REMOVED_COLLECTIONS = {"Chair_v3", "Stage_v3", "Collection"}  # 椅子・ライト・カメラはスタジオ側の道具立て
HEAD_PART_PATTERN = re.compile(r"^(hair_|bun_|ear_|earring_)")  # 首より下は動かさない


def add_empty(name, world_position, parent, scale=(1.0, 1.0, 1.0)):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_size = 0.05
    empty.location = world_position
    empty.scale = scale
    bpy.context.scene.collection.objects.link(empty)
    attach(empty, parent)
    return empty


def attach(child, parent):
    if parent is None:
        return
    child.parent = parent
    # 親の matrix_world は更新しないと古い値のまま。ずれた逆行列を入れると子の位置が親の分だけずれる
    bpy.context.view_layer.update()
    # 親の位置・回転を打ち消して、見た目の位置を変えずに親子にする
    child.matrix_parent_inverse = parent.matrix_world.inverted()


def scale_about_pivot(obj, pivot, factor):
    # 原点ではなく頭の中心を基準に拡大しないと、お団子や髪が頭からずれる
    around_pivot = (
        Matrix.Translation(pivot) @ Matrix.Scale(factor, 4) @ Matrix.Translation(-pivot)
    )
    obj.matrix_world = around_pivot @ obj.matrix_world


def main():
    for obj in list(bpy.data.objects):
        if any(c.name in REMOVED_COLLECTIONS for c in obj.users_collection):
            bpy.data.objects.remove(obj, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    root = add_empty("Tetsuko", (0, 0, 0), None)
    neck = add_empty("Neck", NECK_PIVOT, root)
    head = add_empty("Head", HEAD_PIVOT, neck)
    add_empty("FaceAnchor", FACE_ANCHOR_POSITION, head, FACE_ANCHOR_SCALE)
    bpy.context.view_layer.update()

    for mesh in meshes:
        if HAIR_PATTERN.match(mesh.name):
            scale_about_pivot(mesh, HEAD_PIVOT, HAIR_SCALE)
    bpy.context.view_layer.update()

    for mesh in meshes:
        attach(mesh, head if HEAD_PART_PATTERN.match(mesh.name) else root)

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
    )
    print(f"exported {OUTPUT_PATH}: {len(meshes)} meshes")


main()
