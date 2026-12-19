# build_guest_parts.py のあとに Blender 上で exec する。全パーツを並べた preview_all.jpg と、
# 徹子（tetsuko_v3.blend）と並べた preview_front.jpg / preview_three_quarter.jpg を書き出す。
# 顔はカメラ映像が入るので、目と鼻だけの仮の顔をプレビュー専用に置く（書き出しには含まれない）。
import math
import os

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

# このスクリプトのあるフォルダ（web/assets/GuestV1）の 1 つ上。Blender 上で exec されて __file__ が無いときは作業フォルダから探す
HERE = (os.path.dirname(os.path.dirname(os.path.abspath(__file__))) if "__file__" in globals()
        else os.path.abspath("web/assets"))
OUT_DIR = f"{HERE}/GuestV1"
TETSUKO_BLEND = f"{HERE}/TetsukoV3/tetsuko_v3.blend"
PREVIEW_COLL = "GuestV1_Preview"
HEAD_PIVOT = Vector((0.0, -0.03, 1.20))
HAIR_SCALE = 1.15 * 1.15
# export_avatar.py と同じ FaceAnchor の位置・スケール
ANCHOR_POSITION = Vector((0.0, -0.28, 1.23))
ANCHOR_SCALE = (0.052, 0.045, 0.045)
CELL_W = 2.0
CELL_H = 3.8


def reset_preview():
    coll = bpy.data.collections.get(PREVIEW_COLL)
    if coll:
        for obj in list(coll.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.collections.remove(coll)
    coll = bpy.data.collections.new(PREVIEW_COLL)
    bpy.context.scene.collection.children.link(coll)
    return coll


def copy_part(name, coll, offset, anchored=False):
    src = bpy.data.objects[name]
    obj = src.copy()  # メッシュは共有
    coll.objects.link(obj)
    if anchored:
        obj.scale = ANCHOR_SCALE
        obj.location = ANCHOR_POSITION + offset
    else:
        obj.location = offset
    return obj


def blob(coll, name, location, radii, mat, segments=(12, 8)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments[0], v_segments=segments[1], radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    coll.objects.link(obj)


def stand_in_face(coll, offset):
    skin = bpy.data.materials["Skin"]
    black = bpy.data.materials["Shoe"]
    center = Vector((0.0, -0.20, 1.22))
    radii = Vector((0.36, 0.30, 0.38))
    blob(coll, "pv_face", center + offset, radii, skin, (20, 12))
    blob(coll, "pv_nose", Vector((0, -0.50, 1.26)) + offset, (0.04, 0.05, 0.06), skin)
    for side in (-1, 1):
        x, z = 0.164 * side, 1.35
        nx, nz = (x - center.x) / radii.x, (z - center.z) / radii.z
        y = center.y - radii.y * math.sqrt(max(1 - nx * nx - nz * nz, 0))
        blob(coll, "pv_eye", Vector((x, y - 0.005, z)) + offset, (0.035, 0.015, 0.045), black)
    blob(coll, "pv_mouth", Vector((0, -0.43, 1.03)) + offset, (0.09, 0.02, 0.025),
         bpy.data.materials["HairTie"])


# 実機では TopMain の色をプレイヤーが選ぶ。プレビューでは衣装ごとに「らしい色」で見せる
TOP_PREVIEW_COLORS = {
    "tshirt": "#3f7f8f", "labcoat": "#f2f2ee", "happi": "#c0392b", "montsuki": "#1d1d24",
    "jersey": "#2d5fa8", "tuxedo": "#1d1d24", "spacesuit": "#d9dde2",
}


def tint_top(obj, top):
    base = bpy.data.materials["TopMain"]
    tinted = base.copy()
    tinted.name = f"TopMain_pv_{top}"
    bsdf = next(n for n in tinted.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    rgb = [c / 255 for c in bytes.fromhex(TOP_PREVIEW_COLORS[top].lstrip("#"))]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    bsdf.inputs["Base Color"].default_value = (*linear, 1.0)
    for index, slot in enumerate(obj.material_slots):
        if slot.material == base:
            slot.link = "OBJECT"
            slot.material = tinted


def assemble(coll, offset, hair="short", top="tshirt", head=None, face=None, ear=None, hand=None):
    offset = Vector(offset)
    parts = ["Body", "Bottom", f"Top_{top}", f"Hair_{hair}"]
    for name in parts:
        obj = copy_part(name, coll, offset)
        if name.startswith("Top_"):
            tint_top(obj, top)
    if head:
        # 帽子類は short の位置が基準。髪の hatLift だけ上げて乗せる（アプリの applyGuestLook と同じ）
        lift = bpy.data.objects[f"Hair_{hair}"].get("hatLift", 0.0)
        copy_part(f"HeadAcc_{head}", coll, offset + Vector((0, 0, lift)))
    if ear:
        copy_part(f"EarAcc_{ear}", coll, offset)
    if hand:
        copy_part(f"HandAcc_{hand}", coll, offset)
    if face:
        copy_part(f"FaceAcc_{face}", coll, offset, anchored=True)
    stand_in_face(coll, offset)


def add_tetsuko_reference(coll, offset):
    with bpy.data.libraries.load(TETSUKO_BLEND, link=False) as (data_from, data_to):
        data_to.collections = ["Tetsuko_v3"]
    appended = data_to.collections[0]
    for obj in list(appended.objects):
        appended.objects.unlink(obj)
        coll.objects.link(obj)
        if obj.name.startswith(("hair_", "bun_")):
            obj.data.transform(Matrix.Scale(HAIR_SCALE, 4))
            obj.location = HEAD_PIVOT + (obj.location - HEAD_PIVOT) * HAIR_SCALE
        obj.location += Vector(offset)
    bpy.data.collections.remove(appended)


def setup_stage(coll):
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.78, 0.80, 0.82, 1)
    bg.inputs["Strength"].default_value = 0.6
    for name, rotation, energy in (("pv_key", (50, 0, -35), 1.6), ("pv_fill", (65, 0, 40), 0.7)):
        data = bpy.data.lights.new(name, "SUN")
        data.energy = energy
        light = bpy.data.objects.new(name, data)
        light.rotation_euler = Euler([math.radians(a) for a in rotation])
        coll.objects.link(light)
    cam_data = bpy.data.cameras.new("pv_cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("pv_cam", cam_data)
    coll.objects.link(cam)
    scene.camera = cam
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 90
    return cam


def shoot(cam, path, target, ortho_scale, yaw_deg, width, height):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = width, height
    cam.data.ortho_scale = ortho_scale
    yaw = math.radians(yaw_deg)
    direction = Vector((math.sin(yaw), -math.cos(yaw), 0.0))
    cam.location = Vector(target) + direction * 12
    cam.rotation_euler = Euler((math.radians(90), 0, yaw))
    scene.render.filepath = path
    # シーンに元からあるオブジェクト（作業中の別モデルなど）は写さない。終わったら元に戻す
    hidden = [o for o in bpy.data.objects if not o.hide_render and PREVIEW_COLL not in
              [c.name for c in o.users_collection]]
    for obj in hidden:
        obj.hide_render = True
    try:
        bpy.ops.render.render(write_still=True)
    finally:
        for obj in hidden:
            obj.hide_render = False


def main():
    coll = reset_preview()
    cam = setup_stage(coll)

    hairs = ["short", "afro", "regent", "chonmage", "mohawk", "moriage", "bald"]
    hats = ["silkhat", "crown", "hardhat", "catears", "partyhat"]
    tops = ["tshirt", "labcoat", "happi", "montsuki", "jersey", "tuxedo", "spacesuit"]
    # 1 行目：髪 7 種＋徹子
    for i, hair in enumerate(hairs):
        assemble(coll, (i * CELL_W, 0, 0), hair=hair, top="tshirt")
    add_tetsuko_reference(coll, (7 * CELL_W, 0, 0))
    # 2 行目：服（まだ古いまま）
    for i, top in enumerate(tops):
        assemble(coll, (i * CELL_W, 0, -CELL_H), hair="short", top=top)
    # 3 行目：帽子類 5 種を short に（基準の位置）＋メガネ 3 種
    for i, hat in enumerate(hats):
        assemble(coll, (i * CELL_W, 0, -2 * CELL_H), hair="short", top="tshirt", head=hat)
    for i, glasses in enumerate(["round_glasses", "hana_megane", "star_sunglasses"]):
        assemble(coll, ((5 + i) * CELL_W, 0, -2 * CELL_H), hair="short", top="tshirt", face=glasses)
    # 4 行目：全髪型に帽子が乗るか（hatLift の確認）
    combos = [("afro", "silkhat"), ("regent", "crown"), ("chonmage", "hardhat"), ("mohawk", "catears"),
              ("moriage", "partyhat"), ("bald", "silkhat"), ("afro", "crown")]
    for i, (hair, hat) in enumerate(combos):
        assemble(coll, (i * CELL_W, 0, -3 * CELL_H), hair=hair, top="tuxedo", head=hat)
    # 5 行目：手に持つもの 5 種＋イヤリング 2 種
    for i, hand in enumerate(["bouquet", "sensu", "mic", "temiyage", "bear"]):
        assemble(coll, (i * CELL_W, 0, -4 * CELL_H), hair="short", top="tshirt", hand=hand)
    for i, ear in enumerate(["hoop", "stud"]):
        assemble(coll, ((5 + i) * CELL_W, 0, -4 * CELL_H), hair="short", top="tshirt", ear=ear)

    # 徹子と並べた比較（正面・3/4）。ほかの絵と重ならないよう下の方に置く
    pair_z = -20.0
    assemble(coll, (0, 0, pair_z), hair="short", top="labcoat", face="round_glasses", ear="hoop", hand="bouquet")
    add_tetsuko_reference(coll, (1.4, 0, pair_z))
    for name, yaw in (("front", 0), ("three_quarter", 32)):
        shoot(cam, f"{OUT_DIR}/preview_{name}.jpg", (0.7, 0, pair_z + 1.0), 4.4, yaw, 1600, 1000)
    # 8 列 × 5 行。ortho_scale は縦横の長い方（ここでは縦）。縦は 5 行（約 18m）＋余白
    shoot(cam, f"{OUT_DIR}/preview_all.jpg", (3.5 * CELL_W, 0, -6.4), 18.2, 0, 2400, 2600)
    print("rendered preview_all")


main()
