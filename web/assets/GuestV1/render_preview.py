# build_guest_parts.py のあとに Blender 上で exec する。全パーツを並べた preview_all.jpg と、
# 徹子（tetsuko_v3.blend）と並べた preview_front.jpg / preview_three_quarter.jpg を書き出す。
# 顔はカメラ映像が入るので、目と鼻だけの仮の顔をプレビュー専用に置く（書き出しには含まれない）。
import math
import os

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

HERE = "/Users/soma/orca/workspaces/TetsukoOnline/t502-guest-parts-model/web/assets"
OUT_DIR = f"{HERE}/GuestV1"
TETSUKO_BLEND = f"{HERE}/TetsukoV3/tetsuko_v3.blend"
PREVIEW_COLL = "GuestV1_Preview"
HEAD_PIVOT = Vector((0.0, -0.03, 1.20))
HAIR_SCALE = 1.15 * 1.15
# export_avatar.py と同じ FaceAnchor の位置・スケール
ANCHOR_POSITION = Vector((0.0, -0.28, 1.23))
ANCHOR_SCALE = (0.052, 0.045, 0.045)
CELL_W = 1.6
CELL_H = 2.5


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


def assemble(coll, offset, hair="short", top="tshirt", head=None, face=None, ear=None):
    offset = Vector(offset)
    parts = ["Body", "Bottom", f"Top_{top}", f"Hair_{hair}"]
    if head:
        parts.append(f"HeadAcc_{head}")
    if ear:
        parts.append(f"EarAcc_{ear}")
    for name in parts:
        copy_part(name, coll, offset)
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

    hairs = ["short", "bob", "long", "ponytail", "curly", "bald"]
    tops = ["tshirt", "shirt", "sweater", "jacket"]
    for i, hair in enumerate(hairs):
        assemble(coll, (i * CELL_W, 0, 0), hair=hair, top="tshirt")
    add_tetsuko_reference(coll, (6 * CELL_W, 0, 0))
    for i, top in enumerate(tops):
        assemble(coll, (i * CELL_W, 0, -CELL_H), hair="short", top=top)
    accessories = [dict(head="cap"), dict(head="beanie"), dict(head="ribbon"),
                   dict(face="round_glasses"), dict(face="square_glasses"),
                   dict(ear="hoop"), dict(ear="stud")]
    for i, acc in enumerate(accessories):
        assemble(coll, (i * CELL_W, 0, -2 * CELL_H), hair="bob", top="jacket", **acc)
    # 帽子は髪型ごとの専用版が無いので、いちばん大きい髪（くせ毛・ロング）でも乗るか確認する
    assemble(coll, (0, 0, -3 * CELL_H), hair="curly", top="sweater", head="cap")
    assemble(coll, (CELL_W, 0, -3 * CELL_H), hair="curly", top="sweater", head="beanie")
    assemble(coll, (2 * CELL_W, 0, -3 * CELL_H), hair="long", top="shirt", head="cap")
    assemble(coll, (3 * CELL_W, 0, -3 * CELL_H), hair="ponytail", top="shirt", head="beanie")
    assemble(coll, (4 * CELL_W, 0, -3 * CELL_H), hair="long", top="jacket", head="ribbon",
             face="round_glasses", ear="hoop")
    assemble(coll, (5 * CELL_W, 0, -3 * CELL_H), hair="bald", top="tshirt", face="square_glasses", ear="stud")

    # 徹子と並べた比較（正面・3/4）。ほかの絵と重ならないよう下の方に置く
    pair_z = -20.0
    assemble(coll, (0, 0, pair_z), hair="bob", top="jacket", face="round_glasses", ear="hoop")
    add_tetsuko_reference(coll, (1.4, 0, pair_z))
    for name, yaw in (("front", 0), ("three_quarter", 32)):
        shoot(cam, f"{OUT_DIR}/preview_{name}.jpg", (0.7, 0, pair_z + 1.0), 4.4, yaw, 1600, 1000)
    # 7 列 × 4 行。横が長辺なので ortho_scale は横幅（avatar 1 体の幅は約 1.2m）
    shoot(cam, f"{OUT_DIR}/preview_all.jpg", (3 * CELL_W, 0, -2.6), 12.4, 0, 2000, 1800)
    print("rendered preview_all")


main()
