# ローポリ・デフォルメ徹子 V3（ピンクジャケット＋黒ボウタイ＋臙脂スカート、赤い肘掛け椅子）。
# reference_3view.jpg の三面図を数値に起こしたもの。正面は -Y、単位 m、床が Z=0。
#
# 実行: Blender の Python で exec するか、blender -b --python build_tetsuko_v3.py
# 再実行すると V3 のコレクションだけ消して作り直す（他のオブジェクトには触らない）。
#
# メッシュは bpy.ops を使わず bmesh で作る。MCP 経由の実行ではオペレーターの context が不安定なため。
# スケールは頂点に焼き込み、オブジェクトのスケールは常に 1（glb にしたときボーンを足しやすくする）。
import math

import bmesh
import bpy
from mathutils import Vector

COLL_BODY = "Tetsuko_v3"
COLL_CHAIR = "Chair_v3"
COLL_STAGE = "Stage_v3"

# ローポリの面の見え方を決める分割数。上げると滑らかになって三面図の雰囲気から離れる
HAIR_SEGMENTS = (16, 10)
FACE_SEGMENTS = (20, 12)
PART_SEGMENTS = (12, 8)
SMALL_SEGMENTS = (8, 5)

# 顔は楕円体。目や口はこの表面に沿って置く
FACE_CENTER = Vector((0.0, -0.20, 1.20))
FACE_RADII = Vector((0.26, 0.25, 0.21))

# 横の髪があごの高さまで降りるよう、楕円体の中心を下げて縦に伸ばし、底は平らに切る
HAIR_CENTER = Vector((0.0, -0.04, 1.43))
HAIR_RADII = Vector((0.46, 0.44, 0.44))
HAIR_BOTTOM_Z = 1.04
# 前髪の下端（直線）。ここが曲がると別キャラになる
BANGS_BOTTOM_Z = 1.37
# 顔を出すために髪から切り抜く範囲（この幅より外側が耳を隠すサイドの髪になる）
FACE_OPENING_HALF_WIDTH = 0.27
FACE_OPENING_BACK_Y = -0.08


# ---------- scene reset ----------
def remove_collection(name):
    coll = bpy.data.collections.get(name)
    if coll is None:
        return
    for obj in list(coll.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(coll)


def reset_scene():
    for name in (COLL_BODY, COLL_CHAIR, COLL_STAGE):
        remove_collection(name)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def new_collection(name):
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    return coll


# ---------- materials ----------
def srgb_to_linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def material(name, rgb, roughness=0.6, metallic=0.0):
    existing = bpy.data.materials.get(name)
    if existing:
        bpy.data.materials.remove(existing)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*[srgb_to_linear(c) for c in rgb], 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    mat.diffuse_color = (*rgb, 1.0)
    return mat


def build_materials():
    return {
        "skin": material("v3_skin", (0.93, 0.76, 0.64), 0.6),
        "cheek": material("v3_cheek", (0.95, 0.62, 0.60), 0.7),
        "hair": material("v3_hair", (0.16, 0.11, 0.10), 0.55),
        "eye_white": material("v3_eye_white", (1.0, 1.0, 1.0), 0.3),
        "iris": material("v3_iris", (0.36, 0.22, 0.14), 0.3),
        "black": material("v3_black", (0.05, 0.05, 0.05), 0.45),
        "lid": material("v3_lid_brown", (0.45, 0.28, 0.22), 0.6),
        "lip": material("v3_lip_red", (0.82, 0.10, 0.15), 0.35),
        "teeth": material("v3_teeth", (1.0, 0.98, 0.95), 0.3),
        "jacket": material("v3_jacket_pink", (0.86, 0.24, 0.48), 0.6),
        "skirt": material("v3_skirt_burgundy", (0.48, 0.09, 0.19), 0.65),
        "gold": material("v3_gold", (0.88, 0.64, 0.22), 0.3, 0.85),
        "chair_red": material("v3_chair_red", (0.72, 0.18, 0.18), 0.7),
        "wood": material("v3_chair_wood", (0.55, 0.36, 0.22), 0.55),
    }


# ---------- mesh builders ----------
def to_object(name, bm, mat, coll, location=(0, 0, 0), rotation=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.rotation_euler = [math.radians(a) for a in rotation]
    coll.objects.link(obj)
    return obj


def ellipsoid(name, location, radii, mat, coll, segments=PART_SEGMENTS, rotation=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments[0], v_segments=segments[1], radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
    return to_object(name, bm, mat, coll, location, rotation)


def block(name, location, half_size, mat, coll, rotation=(0, 0, 0), bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.scale(bm, vec=Vector(half_size), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, offset_type="OFFSET",
                        profile_type="SUPERELLIPSE", segments=1, profile=0.5, affect="EDGES")
    return to_object(name, bm, mat, coll, location, rotation)


def frustum(name, location, radius_bottom, radius_top, depth, mat, coll,
            segments=12, scale=(1, 1, 1), rotation=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments,
                          radius1=radius_bottom, radius2=radius_top, depth=depth)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return to_object(name, bm, mat, coll, location, rotation)


def limb(name, start, end, radius_start, radius_end, mat, coll, segments=10):
    """start→end を結ぶ円錐台（腕・脚・柱）"""
    start, end = Vector(start), Vector(end)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments,
                          radius1=radius_start, radius2=radius_end, depth=(end - start).length)
    align = Vector((0, 0, 1)).rotation_difference((end - start).normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=align, verts=bm.verts)
    return to_object(name, bm, mat, coll, (start + end) / 2)


def face_point(x, z, lift=0.0):
    """顔の楕円体の表面上の点。lift だけ手前（-Y）に出す"""
    nx = x / FACE_RADII.x
    nz = (z - FACE_CENTER.z) / FACE_RADII.z
    depth = math.sqrt(max(1.0 - nx * nx - nz * nz, 0.0))
    return (x, FACE_CENTER.y - FACE_RADII.y * depth - lift, z)


def apply_boolean_difference(target, cutter):
    """ブーリアンを評価済みメッシュで焼き込む（bpy.ops.modifier_apply は context 依存なので避ける）"""
    mod = target.modifiers.new("cut", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = cutter
    depsgraph = bpy.context.evaluated_depsgraph_get()
    baked = bpy.data.meshes.new_from_object(target.evaluated_get(depsgraph))
    old_mesh = target.data
    target.modifiers.remove(mod)
    target.data = baked
    baked.name = target.name
    bpy.data.meshes.remove(old_mesh)
    bpy.data.objects.remove(cutter, do_unlink=True)


# ---------- parts ----------
def build_hair(m, coll):
    hair = ellipsoid("hair_main", HAIR_CENTER, HAIR_RADII, m["hair"], coll, HAIR_SEGMENTS)
    opening_height = BANGS_BOTTOM_Z - 0.9
    cutter = block("face_opening_cutter",
                   (0, FACE_OPENING_BACK_Y - 0.5, 0.9 + opening_height / 2),
                   (FACE_OPENING_HALF_WIDTH, 0.5, opening_height / 2), m["hair"], coll)
    apply_boolean_difference(hair, cutter)
    bottom_cutter = block("hair_bottom_cutter", (0, 0, HAIR_BOTTOM_Z - 0.5), (1.0, 1.0, 0.5), m["hair"], coll)
    apply_boolean_difference(hair, bottom_cutter)

    # 顔の両脇であごの高さまで降りるサイドの髪（耳を隠す）
    for side in (-1, 1):
        ellipsoid(f"hair_side_{side}", (0.30 * side, -0.03, 1.20), (0.12, 0.24, 0.17), m["hair"], coll, (12, 8))

    # 頭頂のお団子：平たい土台＋小さいドームの 2 段
    ellipsoid("bun_base", (0, -0.02, 1.86), (0.14, 0.13, 0.055), m["hair"], coll, (10, 6))
    ellipsoid("bun_top", (0, -0.02, 1.905), (0.09, 0.085, 0.055), m["hair"], coll, (10, 6))


def build_face(m, coll):
    ellipsoid("face", FACE_CENTER, FACE_RADII, m["skin"], coll, FACE_SEGMENTS)
    for side in (-1, 1):
        ellipsoid(f"ear_{side}", (0.25 * side, -0.10, 1.20), (0.03, 0.05, 0.06), m["skin"], coll, SMALL_SEGMENTS)
        build_eye(m, coll, side)
        ellipsoid(f"cheek_{side}", face_point(0.15 * side, 1.16, -0.008), (0.05, 0.012, 0.03), m["cheek"], coll)
        build_earring(m, coll, side)
    ellipsoid("nose", face_point(0.0, 1.19, -0.01), (0.025, 0.025, 0.03), m["skin"], coll, SMALL_SEGMENTS)
    build_mouth(m, coll)


def build_eye(m, coll, side):
    x, z = 0.12 * side, 1.28
    # 黒い楕円を白目の後ろに少し大きく敷いて、上側が太い「囲み目」にする
    ellipsoid(f"eyeliner_{side}", face_point(x, z + 0.006, 0.004), (0.068, 0.025, 0.058), m["black"], coll)
    ellipsoid(f"eye_white_{side}", face_point(x, z, 0.010), (0.058, 0.025, 0.047), m["eye_white"], coll)
    ellipsoid(f"iris_{side}", face_point(x - 0.004 * side, z - 0.002, 0.022), (0.038, 0.016, 0.042), m["iris"], coll)
    ellipsoid(f"pupil_{side}", face_point(x - 0.004 * side, z - 0.002, 0.030), (0.018, 0.012, 0.022), m["black"], coll)
    ellipsoid(f"eye_highlight_{side}", face_point(x - 0.016 * side, z + 0.016, 0.036), (0.009, 0.006, 0.009),
              m["eye_white"], coll, SMALL_SEGMENTS)
    # 目尻の跳ね上げ
    block(f"eye_wing_{side}", face_point(x + 0.068 * side, z + 0.02, 0.0), (0.022, 0.012, 0.006), m["black"], coll,
          rotation=(0, -25 * side, -30 * side))
    # 二重の線：徹子らしさの印
    ellipsoid(f"eyelid_line_{side}", face_point(x, z + 0.07, 0.004), (0.05, 0.010, 0.006), m["lid"], coll)


def build_mouth(m, coll):
    z = 1.11
    ellipsoid("lips", face_point(0, z, 0.0), (0.10, 0.03, 0.042), m["lip"], coll)
    ellipsoid("mouth_inside", face_point(0, z, 0.012), (0.085, 0.022, 0.030), m["black"], coll)
    ellipsoid("teeth", face_point(0, z + 0.012, 0.02), (0.076, 0.02, 0.016), m["teeth"], coll)


def build_earring(m, coll, side):
    ellipsoid(f"earring_hook_{side}", (0.30 * side, -0.23, 1.10), (0.022, 0.022, 0.022), m["gold"], coll,
              SMALL_SEGMENTS)
    # 6 分割の球を縦に伸ばすと、三面図の多面体のしずく型になる
    ellipsoid(f"earring_drop_{side}", (0.31 * side, -0.23, 1.02), (0.034, 0.034, 0.065), m["gold"], coll, (6, 4))


def build_torso(m, coll):
    limb("neck", (0, -0.02, 0.95), (0, -0.04, 1.10), 0.06, 0.055, m["skin"], coll)
    ellipsoid("torso_jacket", (0, 0.03, 0.76), (0.25, 0.20, 0.26), m["jacket"], coll)
    frustum("collar", (0, -0.01, 0.99), 0.13, 0.085, 0.07, m["jacket"], coll, segments=12)
    ellipsoid("blouse", (0, -0.15, 0.82), (0.10, 0.05, 0.16), m["black"], coll)
    for side in (-1, 1):
        block(f"lapel_{side}", (0.09 * side, -0.185, 0.84), (0.035, 0.012, 0.12), m["jacket"], coll,
              rotation=(-8, 20 * side, 0))
    build_bow(m, coll)


def build_bow(m, coll):
    z = 0.93
    for side in (-1, 1):
        ellipsoid(f"bow_loop_{side}", (0.075 * side, -0.20, z), (0.075, 0.03, 0.045), m["black"], coll,
                  rotation=(0, -10 * side, 0))
        block(f"bow_tail_{side}", (0.04 * side, -0.215, 0.84), (0.026, 0.008, 0.07), m["black"], coll,
              rotation=(-10, -15 * side, 0))
    ellipsoid("bow_knot", (0, -0.225, z), (0.035, 0.03, 0.035), m["black"], coll)
    ellipsoid("brooch", (0, -0.252, z), (0.026, 0.014, 0.026), m["gold"], coll, SMALL_SEGMENTS)


def build_arms(m, coll):
    for side in (-1, 1):
        shoulder = (0.24 * side, 0.03, 0.91)
        elbow = (0.31 * side, -0.08, 0.68)
        wrist = (0.13 * side, -0.33, 0.61)
        ellipsoid(f"shoulder_{side}", shoulder, (0.085, 0.085, 0.085), m["jacket"], coll)
        limb(f"upper_arm_{side}", shoulder, elbow, 0.078, 0.066, m["jacket"], coll)
        ellipsoid(f"elbow_{side}", elbow, (0.066, 0.066, 0.066), m["jacket"], coll, SMALL_SEGMENTS)
        limb(f"forearm_{side}", elbow, wrist, 0.064, 0.058, m["jacket"], coll)
        limb(f"blouse_cuff_{side}", wrist, (0.11 * side, -0.35, 0.605), 0.045, 0.042, m["black"], coll)
        for i, t in enumerate((0.72, 0.85)):
            button = Vector(elbow).lerp(Vector(wrist), t) + Vector((0.055 * side, -0.01, 0.0))
            ellipsoid(f"cuff_button_{side}_{i}", button, (0.012, 0.012, 0.012), m["gold"], coll, SMALL_SEGMENTS)
        ellipsoid(f"hand_{side}", (0.07 * side, -0.39, 0.60), (0.055, 0.07, 0.028), m["skin"], coll,
                  rotation=(0, 0, 25 * side))
        ellipsoid(f"ring_{side}", (0.055 * side, -0.43, 0.618), (0.014, 0.014, 0.010), m["gold"], coll,
                  SMALL_SEGMENTS)


def build_skirt(m, coll):
    # 膝の上（座った太もも）と、膝から床へ落ちる裾の 2 つで座り姿のシルエットを作る
    ellipsoid("skirt_lap", (0, -0.22, 0.50), (0.25, 0.34, 0.10), m["skirt"], coll)
    drape = frustum("skirt_drape", (0, -0.42, 0.29), 0.36, 0.25, 0.46, m["skirt"], coll,
                    segments=24, scale=(1.0, 0.62, 1.0))
    add_pleats(drape)
    for side in (-1, 1):
        ellipsoid(f"shoe_{side}", (0.09 * side, -0.61, 0.035), (0.045, 0.08, 0.035), m["black"], coll,
                  SMALL_SEGMENTS)
        block(f"heel_{side}", (0.09 * side, -0.54, 0.03), (0.025, 0.02, 0.03), m["black"], coll)


def add_pleats(drape):
    """裾の頂点を 1 つおきに内側へ寄せて、ローポリのプリーツにする"""
    bm = bmesh.new()
    bm.from_mesh(drape.data)
    hem_verts = [v for v in bm.verts if v.co.z < 0]
    for v in hem_verts:
        angle = math.atan2(v.co.y, v.co.x)
        if round(angle / (2 * math.pi / 24)) % 2 == 0:
            v.co.x *= 0.9
            v.co.y *= 0.9
    bm.to_mesh(drape.data)
    bm.free()


def build_chair(m, coll):
    block("chair_seat_cushion", (0, -0.02, 0.395), (0.30, 0.28, 0.045), m["chair_red"], coll, bevel=0.02)
    block("chair_seat_frame", (0, -0.02, 0.33), (0.33, 0.31, 0.035), m["wood"], coll, bevel=0.01)
    for side in (-1, 1):
        limb(f"chair_leg_front_{side}", (0.29 * side, -0.29, 0.0), (0.29 * side, -0.29, 0.30), 0.022, 0.032,
             m["wood"], coll, segments=6)
        limb(f"chair_leg_back_{side}", (0.29 * side, 0.27, 0.0), (0.29 * side, 0.25, 0.30), 0.022, 0.032,
             m["wood"], coll, segments=6)
        limb(f"chair_arm_post_{side}", (0.40 * side, -0.28, 0.33), (0.40 * side, -0.28, 0.60), 0.028, 0.03,
             m["wood"], coll, segments=6)
        block(f"chair_arm_support_{side}", (0.36 * side, -0.28, 0.345), (0.05, 0.03, 0.02), m["wood"], coll)
        block(f"chair_armrest_{side}", (0.40 * side, -0.06, 0.60), (0.04, 0.24, 0.025), m["wood"], coll,
              bevel=0.01)
        block(f"chair_arm_pad_{side}", (0.40 * side, -0.08, 0.632), (0.034, 0.13, 0.014), m["chair_red"], coll,
              bevel=0.006)
        block(f"chair_arm_back_join_{side}", (0.36 * side, 0.22, 0.52), (0.03, 0.05, 0.10), m["wood"], coll)
    # 背もたれは上端を少し後ろへ倒す
    block("chair_back_frame", (0, 0.30, 0.70), (0.31, 0.035, 0.29), m["wood"], coll, rotation=(-8, 0, 0),
          bevel=0.02)
    block("chair_back_panel", (0, 0.262, 0.70), (0.25, 0.015, 0.23), m["chair_red"], coll, rotation=(-8, 0, 0),
          bevel=0.015)


def build_lights(coll):
    def area(name, location, energy, size):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.size = size
        obj = bpy.data.objects.new(name, data)
        obj.location = location
        obj.rotation_euler = (Vector((0, 0, 1.0)) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
        coll.objects.link(obj)

    area("v3_key", (-2.0, -3.0, 3.0), 350, 2.0)
    area("v3_fill", (2.4, -2.4, 1.8), 150, 2.0)
    area("v3_rim", (0.5, 2.6, 3.0), 250, 2.0)
    # AgX だと色が浅くなり、三面図の彩度が出ないため Standard にする
    bpy.context.scene.view_settings.view_transform = "Standard"


def build():
    reset_scene()
    m = build_materials()
    body = new_collection(COLL_BODY)
    chair = new_collection(COLL_CHAIR)
    stage = new_collection(COLL_STAGE)
    build_hair(m, body)
    build_face(m, body)
    build_torso(m, body)
    build_arms(m, body)
    build_skirt(m, body)
    build_chair(m, chair)
    build_lights(stage)
    print("built", len(body.objects), "body parts,", len(chair.objects), "chair parts")


build()
