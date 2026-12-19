# ゲスト用の素体＋全パーツ（徹子 V3 と同じ作風のローポリ）。
# ID・ノード名は shared/src/guestLook.ts（HAIR_IDS ほか）と完全に一致させる。
#
# 座標は V3 の Blender 座標（正面 -Y、単位 m、床 Z=0、座面の上面 Z=0.44）。
# 髪は export_avatar.py が書き出し時にかける拡大（HAIR_SCALE）を、ここで先に焼き込んである。
# FaceAcc_* だけは「FaceAnchor のローカル座標（canonical face の cm）」で作る：
#   Blender 軸は X=横、Y=-奥行き（canonical の z）、Z=縦（canonical の y）。
#
# 実行: Blender の Python で exec するか、blender -b --python build_guest_parts.py
# 再実行するとコレクション GuestV1 だけ消して作り直す（他のオブジェクトには触らない）。
# メッシュは bpy.ops を使わず bmesh で作る（MCP 経由だと operator の context が不安定なため）。
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

COLL_NAME = "GuestV1"

HAIR_IDS = ["short", "bob", "long", "ponytail", "curly", "bald"]
TOP_IDS = ["tshirt", "shirt", "sweater", "jacket"]
HEAD_ACC_IDS = ["cap", "beanie", "ribbon"]
FACE_ACC_IDS = ["round_glasses", "square_glasses"]
EAR_ACC_IDS = ["hoop", "stud"]

BIG = (16, 10)
MID = (12, 8)
SMALL = (8, 5)

# V3 の export_avatar.py と同じ値。髪だけ HEAD_PIVOT を中心にこの倍率で拡大される
HEAD_PIVOT = Vector((0.0, -0.03, 1.20))
HAIR_SCALE = 1.15 * 1.15

# 髪の殻（V3 の hair_main を HAIR_SCALE 倍した値）。前面に顔の窓を開ける
SHELL_CENTER = Vector((0.0, -0.0432, 1.5042))
SHELL_RADII = Vector((0.608, 0.582, 0.582))
WINDOW_HALF_WIDTH = 0.357
WINDOW_BACK_Y = -0.096
WINDOW_TOP_Z = 1.425
WINDOW_BOTTOM_Z = 0.80


# ---------- scene reset / materials ----------
def reset_scene():
    coll = bpy.data.collections.get(COLL_NAME)
    if coll:
        for obj in list(coll.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.collections.remove(coll)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    new = bpy.data.collections.new(COLL_NAME)
    bpy.context.scene.collection.children.link(new)
    return new


def srgb_to_linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def hex_to_rgb(value):
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) / 255 for i in (0, 2, 4))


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
    # Hair / TopMain / Skin は実行時に色を差し替えるので、ここは既定の見た目（カタログの先頭付近）
    return {
        "Hair": material("Hair", hex_to_rgb("#4a3326"), 0.55),
        "TopMain": material("TopMain", hex_to_rgb("#3f7f8f"), 0.65),
        "Skin": material("Skin", hex_to_rgb("#f5cba7"), 0.6),
        # ここから下は固定色
        "Pants": material("Pants", (0.20, 0.22, 0.30), 0.7),
        "Shoe": material("Shoe", (0.07, 0.06, 0.06), 0.45),
        "ShirtWhite": material("ShirtWhite", (0.96, 0.95, 0.92), 0.6),
        "Gold": material("Gold", (0.88, 0.64, 0.22), 0.3, 0.85),
        "Frame": material("Frame", (0.10, 0.09, 0.09), 0.35),
        "Cap": material("Cap", (0.16, 0.30, 0.50), 0.7),
        "Beanie": material("Beanie", (0.90, 0.62, 0.20), 0.85),
        "Ribbon": material("Ribbon", (0.86, 0.24, 0.48), 0.5),
        "HairTie": material("HairTie", (0.80, 0.15, 0.20), 0.5),
    }


# ---------- geometry ----------
class Builder:
    """複数の部品を 1 つのメッシュにまとめる。部品ごとに頂点を焼き込み、面のマテリアル番号で色を分ける"""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def _slot(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def _place(self, verts, matrix, mat):
        bmesh.ops.transform(self.bm, matrix=matrix, verts=verts)
        slot = self._slot(mat)
        for face in {f for v in verts for f in v.link_faces}:
            face.material_index = slot

    @staticmethod
    def _matrix(location, scale, rotation):
        rot = Euler([math.radians(a) for a in rotation], "XYZ").to_matrix().to_4x4()
        return Matrix.Translation(location) @ rot @ Matrix.Diagonal((*scale, 1.0))

    def ellipsoid(self, location, radii, mat, segments=MID, rotation=(0, 0, 0)):
        verts = bmesh.ops.create_uvsphere(self.bm, u_segments=segments[0], v_segments=segments[1],
                                          radius=1.0)["verts"]
        self._place(verts, self._matrix(location, radii, rotation), mat)

    def block(self, location, half_size, mat, rotation=(0, 0, 0)):
        verts = bmesh.ops.create_cube(self.bm, size=2.0)["verts"]
        self._place(verts, self._matrix(location, half_size, rotation), mat)

    def frustum(self, location, radius_bottom, radius_top, depth, mat, segments=12,
                scale=(1, 1, 1), rotation=(0, 0, 0)):
        verts = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segments,
                                      radius1=radius_bottom, radius2=radius_top, depth=depth)["verts"]
        self._place(verts, self._matrix(location, scale, rotation), mat)

    def limb(self, start, end, radius_start, radius_end, mat, segments=10):
        """start→end を結ぶ円錐台（腕・脚・柱）"""
        start, end = Vector(start), Vector(end)
        verts = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segments,
                                      radius1=radius_start, radius2=radius_end,
                                      depth=(end - start).length)["verts"]
        align = Vector((0, 0, 1)).rotation_difference((end - start).normalized()).to_matrix().to_4x4()
        self._place(verts, Matrix.Translation((start + end) / 2) @ align, mat)

    def bar(self, start, end, half_thickness, mat):
        """start→end を結ぶ細い角棒（メガネのつる・枠）"""
        start, end = Vector(start), Vector(end)
        verts = bmesh.ops.create_cube(self.bm, size=2.0)["verts"]
        direction = (end - start).normalized()
        align = Vector((0, 0, 1)).rotation_difference(direction).to_matrix().to_4x4()
        size = Matrix.Diagonal((half_thickness, half_thickness, (end - start).length / 2, 1.0))
        self._place(verts, Matrix.Translation((start + end) / 2) @ align @ size, mat)

    def ring(self, center, radius, half_tube, mat, plane="XZ", segments=16):
        """四角い断面の輪（フープ・丸メガネの枠）。plane は輪が乗る面"""
        ring_verts = []
        for i in range(segments):
            angle = 2 * math.pi * i / segments
            c, s = math.cos(angle), math.sin(angle)
            section = []
            for dr, dn in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                r = radius + dr * half_tube
                if plane == "XZ":
                    # 輪は XZ 面（正面から見て円）、厚みは Y 方向
                    p = (r * c, dn * half_tube, r * s)
                else:
                    p = (r * c, r * s, dn * half_tube)
                section.append(self.bm.verts.new(Vector(p) + Vector(center)))
            ring_verts.append(section)
        for i in range(segments):
            a, b = ring_verts[i], ring_verts[(i + 1) % segments]
            for k in range(4):
                face = self.bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
                face.material_index = self._slot(mat)

    def add_mesh_object(self, obj, mat):
        """別オブジェクト（ブーリアン済み）の面をこのメッシュに取り込む"""
        before = len(self.bm.faces)
        self.bm.from_mesh(obj.data)
        self.bm.faces.ensure_lookup_table()
        slot = self._slot(mat)
        for face in self.bm.faces[before:]:
            face.material_index = slot

    def to_object(self, coll, **custom_props):
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mat in self.mats:
            mesh.materials.append(mat)
        obj = bpy.data.objects.new(self.name, mesh)
        for key, value in custom_props.items():
            obj[key] = value
        coll.objects.link(obj)
        return obj


def temp_object(name, bm, mat, coll, location=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    coll.objects.link(obj)
    return obj


def boolean_cut(target, cutter):
    """ブーリアン差分を評価済みメッシュで焼き込む（modifier_apply は context 依存なので避ける）"""
    mod = target.modifiers.new("cut", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = cutter
    depsgraph = bpy.context.evaluated_depsgraph_get()
    baked = bpy.data.meshes.new_from_object(target.evaluated_get(depsgraph))
    old = target.data
    target.modifiers.remove(mod)
    target.data = baked
    bpy.data.meshes.remove(old)
    bpy.data.objects.remove(cutter, do_unlink=True)


def box_cutter(coll, mat, x_range, y_range, z_range):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    center = Vector(((x_range[0] + x_range[1]) / 2, (y_range[0] + y_range[1]) / 2, (z_range[0] + z_range[1]) / 2))
    half = Vector(((x_range[1] - x_range[0]) / 2, (y_range[1] - y_range[0]) / 2, (z_range[1] - z_range[0]) / 2))
    bmesh.ops.scale(bm, vec=half, verts=bm.verts)
    return temp_object("cutter", bm, mat, coll, center)


def windowed_shell(builder, coll, mat, center, radii, bottom_z, segments=BIG):
    """楕円体の殻から「顔の窓」と下側を切り落として builder に足す。窓は全髪型で共通（髪が顔を塞がない）"""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments[0], v_segments=segments[1], radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
    shell = temp_object("shell", bm, mat, coll, center)
    boolean_cut(shell, box_cutter(coll, mat, (-WINDOW_HALF_WIDTH, WINDOW_HALF_WIDTH),
                                  (-1.6, WINDOW_BACK_Y), (WINDOW_BOTTOM_Z, WINDOW_TOP_Z)))
    boolean_cut(shell, box_cutter(coll, mat, (-2, 2), (-2, 2), (-1.0, bottom_z)))
    # 頂点をワールド座標に焼き込んでから取り込む
    shell.data.transform(Matrix.Translation(center))
    shell.location = (0, 0, 0)
    builder.add_mesh_object(shell, mat)
    bpy.data.objects.remove(shell, do_unlink=True)


def scale_about_head(point, factor=HAIR_SCALE):
    return HEAD_PIVOT + (Vector(point) - HEAD_PIVOT) * factor


# ---------- body ----------
SHOULDER = Vector((0.24, 0.03, 0.91))
ELBOW = Vector((0.31, -0.08, 0.68))
WRIST = Vector((0.13, -0.33, 0.61))
TORSO_CENTER = Vector((0.0, 0.03, 0.76))
TORSO_RADII = Vector((0.25, 0.20, 0.26))


def mirrored(point, side):
    return Vector((point.x * side, point.y, point.z))


def build_body(m, coll):
    b = Builder("Body")
    b.limb((0, -0.02, 0.95), (0, -0.04, 1.10), 0.06, 0.055, m["Skin"])
    for side in (-1, 1):
        upper = mirrored(SHOULDER, side).lerp(mirrored(ELBOW, side), 0.3)
        b.limb(upper, mirrored(ELBOW, side), 0.055, 0.05, m["Skin"], 8)
        b.ellipsoid(mirrored(ELBOW, side), (0.05, 0.05, 0.05), m["Skin"], SMALL)
        b.limb(mirrored(ELBOW, side), mirrored(WRIST, side), 0.05, 0.045, m["Skin"], 8)
        b.ellipsoid((0.07 * side, -0.39, 0.60), (0.055, 0.07, 0.028), m["Skin"], MID, (0, 0, 25 * side))
    return b.to_object(coll)


def build_bottom(m, coll):
    """座った太ももと脛、靴（固定色）。体型スケールには Torso ごと乗る"""
    b = Builder("Bottom")
    b.ellipsoid((0, -0.20, 0.50), (0.25, 0.34, 0.10), m["Pants"], MID)
    for side in (-1, 1):
        b.limb((0.10 * side, -0.05, 0.50), (0.12 * side, -0.52, 0.50), 0.10, 0.075, m["Pants"], 10)
        b.limb((0.12 * side, -0.52, 0.50), (0.12 * side, -0.58, 0.08), 0.075, 0.06, m["Pants"], 10)
        b.ellipsoid((0.12 * side, -0.62, 0.035), (0.05, 0.09, 0.035), m["Shoe"], SMALL)
    return b.to_object(coll)


# ---------- tops ----------
def sleeve(b, mat, side, radius_shoulder, radius_end, reach, cuff=None):
    """reach=1.0 で手首まで、0.45 で半袖。腕は肩→肘→手首の折れ線"""
    shoulder, elbow, wrist = (mirrored(p, side) for p in (SHOULDER, ELBOW, WRIST))
    b.ellipsoid(shoulder, (radius_shoulder + 0.01,) * 3, mat, MID)
    if reach <= 0.6:
        end = shoulder.lerp(elbow, reach / 0.6)
        b.limb(shoulder, end, radius_shoulder, radius_end, mat)
        return
    b.limb(shoulder, elbow, radius_shoulder, radius_end, mat)
    b.ellipsoid(elbow, (radius_end,) * 3, mat, SMALL)
    end = elbow.lerp(wrist, min(reach, 1.0))
    b.limb(elbow, end, radius_end - 0.002, radius_end - 0.012, mat)
    if cuff:
        direction = (wrist - elbow).normalized()
        b.limb(end - direction * 0.04, end, cuff[0], cuff[0] - 0.004, cuff[1], 10)


def torso_shell(b, mat, grow=1.0, height_grow=1.0):
    b.ellipsoid(TORSO_CENTER, (TORSO_RADII.x * grow, TORSO_RADII.y * grow, TORSO_RADII.z * height_grow), mat, BIG)


def build_top_tshirt(m, coll):
    b = Builder("Top_tshirt")
    torso_shell(b, m["TopMain"], 1.04)
    b.frustum((0, -0.01, 0.99), 0.125, 0.10, 0.06, m["TopMain"])
    for side in (-1, 1):
        sleeve(b, m["TopMain"], side, 0.085, 0.078, 0.45)
    return b.to_object(coll)


def build_top_shirt(m, coll):
    b = Builder("Top_shirt")
    torso_shell(b, m["TopMain"], 1.05)
    b.frustum((0, -0.01, 0.99), 0.13, 0.09, 0.07, m["TopMain"])
    b.block((0, -0.205, 0.82), (0.018, 0.012, 0.17), m["ShirtWhite"])  # 前立て
    for i in range(4):
        b.ellipsoid((0, -0.218, 0.93 - i * 0.08), (0.013, 0.008, 0.013), m["ShirtWhite"], SMALL)
    for side in (-1, 1):
        b.block((0.045 * side, -0.185, 0.975), (0.045, 0.014, 0.03), m["TopMain"], (0, -15 * side, 15 * side))
        sleeve(b, m["TopMain"], side, 0.08, 0.066, 1.0, cuff=(0.062, m["ShirtWhite"]))
    return b.to_object(coll)


def build_top_sweater(m, coll):
    b = Builder("Top_sweater")
    torso_shell(b, m["TopMain"], 1.10, 1.04)
    b.frustum((0, -0.01, 1.00), 0.14, 0.115, 0.10, m["TopMain"], 12)  # 厚いタートル襟
    b.frustum((0, 0.03, 0.52), 0.29, 0.28, 0.06, m["TopMain"], 14, scale=(1.0, 0.85, 1.0))  # すそのリブ
    for side in (-1, 1):
        sleeve(b, m["TopMain"], side, 0.095, 0.078, 1.0, cuff=(0.066, m["TopMain"]))
    return b.to_object(coll)


def build_top_jacket(m, coll):
    b = Builder("Top_jacket")
    torso_shell(b, m["TopMain"], 1.08, 1.03)
    b.frustum((0, -0.01, 0.99), 0.135, 0.095, 0.07, m["TopMain"])
    b.ellipsoid((0, -0.17, 0.82), (0.10, 0.05, 0.16), m["ShirtWhite"], MID)  # 中のシャツ
    for side in (-1, 1):
        b.block((0.095 * side, -0.205, 0.84), (0.04, 0.014, 0.14), m["TopMain"], (-8, 20 * side, 0))
        sleeve(b, m["TopMain"], side, 0.083, 0.07, 1.0, cuff=(0.066, m["TopMain"]))
    for i in range(2):
        b.ellipsoid((0, -0.228, 0.76 - i * 0.09), (0.017, 0.01, 0.017), m["Gold"], SMALL)
    return b.to_object(coll)


# ---------- hair ----------
def build_hair_short(m, coll):
    b = Builder("Hair_short")
    # 耳と顔の縁が見えるよう、他の髪型より小さく短く切る
    windowed_shell(b, coll, m["Hair"], Vector((0, -0.05, 1.55)), (0.50, 0.50, 0.45), 1.30)
    return b.to_object(coll)


def side_locks(b, mat, z, radii, x=0.397, y=-0.03):
    for side in (-1, 1):
        b.ellipsoid((x * side, y, z), radii, mat, MID)


def build_hair_bob(m, coll):
    b = Builder("Hair_bob")
    windowed_shell(b, coll, m["Hair"], SHELL_CENTER, tuple(SHELL_RADII), 1.00)
    side_locks(b, m["Hair"], 1.20, (0.159, 0.317, 0.225))  # V3 の hair_side と同じ（耳を隠す）
    return b.to_object(coll)


def build_hair_long(m, coll):
    b = Builder("Hair_long")
    windowed_shell(b, coll, m["Hair"], SHELL_CENTER, tuple(SHELL_RADII), 1.00)
    side_locks(b, m["Hair"], 0.98, (0.12, 0.20, 0.42), x=0.43, y=0.02)  # 肩の外側へ流れる
    b.ellipsoid((0, 0.17, 0.80), (0.46, 0.13, 0.50), m["Hair"], BIG)  # 背中側
    return b.to_object(coll)


def build_hair_ponytail(m, coll):
    b = Builder("Hair_ponytail")
    windowed_shell(b, coll, m["Hair"], SHELL_CENTER - Vector((0, 0, 0.004)), (0.585, 0.562, 0.54), 1.14)
    side_locks(b, m["Hair"], 1.14, (0.10, 0.20, 0.18), x=0.40)
    b.ellipsoid((0, 0.50, 1.60), (0.08, 0.08, 0.06), m["HairTie"], SMALL)
    b.ellipsoid((0, 0.58, 1.34), (0.13, 0.11, 0.34), m["Hair"], MID, (-12, 0, 0))
    return b.to_object(coll)


def build_hair_curly(m, coll):
    b = Builder("Hair_curly")
    windowed_shell(b, coll, m["Hair"], Vector((0, -0.045, 1.50)), (0.52, 0.50, 0.46), 1.16, MID)
    golden = math.pi * (3 - math.sqrt(5))
    count = 20
    for i in range(count):
        # 殻の表面を黄金角でばらまき、顔の窓・下端にかかるものは捨てる
        z = 0.2 + 0.7 * i / (count - 1)
        angle = i * golden
        ring = math.sqrt(1 - z * z)
        point = Vector((math.cos(angle) * ring * 0.52, math.sin(angle) * ring * 0.50,
                        z * 0.46)) + Vector((0, -0.045, 1.50))
        in_window = abs(point.x) < WINDOW_HALF_WIDTH + 0.10 and point.y < WINDOW_BACK_Y + 0.1 \
            and point.z < WINDOW_TOP_Z + 0.12
        if not in_window:
            b.ellipsoid(point, (0.15, 0.15, 0.14), m["Hair"], SMALL)
    for side in (-1, 1):
        b.ellipsoid((0.46 * side, 0.0, 1.30), (0.13, 0.16, 0.15), m["Hair"], SMALL)
        b.ellipsoid((0.43 * side, 0.12, 1.12), (0.13, 0.15, 0.14), m["Hair"], SMALL)
    return b.to_object(coll)


def build_hair_bald(m, coll):
    # 髪の代わりに肌色の頭（色は Skin に追従する）。窓は他の髪型と同じ
    b = Builder("Hair_bald")
    windowed_shell(b, coll, m["Skin"], Vector((0, -0.05, 1.40)), (0.42, 0.41, 0.40), 1.12, MID)
    return b.to_object(coll)


# ---------- head accessories ----------
# 帽子は全髪型の上に乗る大きさ（最も高い髪の頂上は約 z=2.1〜2.2）。窓の上端（z=1.425）より下には降りない
def build_headacc_cap(m, coll):
    b = Builder("HeadAcc_cap")
    cutter_mat = m["Cap"]
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    bmesh.ops.scale(bm, vec=Vector((0.71, 0.69, 0.60)), verts=bm.verts)
    dome = temp_object("dome", bm, cutter_mat, coll, (0, -0.04, 1.72))
    boolean_cut(dome, box_cutter(coll, cutter_mat, (-2, 2), (-2, 2), (-1.0, 1.52)))
    dome.data.transform(Matrix.Translation((0, -0.04, 1.72)))
    dome.location = (0, 0, 0)
    b.add_mesh_object(dome, cutter_mat)
    bpy.data.objects.remove(dome, do_unlink=True)
    b.ellipsoid((0, -0.70, 1.56), (0.34, 0.38, 0.03), cutter_mat, MID, (-8, 0, 0))  # ひさし
    b.ellipsoid((0, -0.04, 2.30), (0.04, 0.04, 0.03), cutter_mat, SMALL)  # 頂のボタン
    return b.to_object(coll)


def build_headacc_beanie(m, coll):
    b = Builder("HeadAcc_beanie")
    mat = m["Beanie"]
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    bmesh.ops.scale(bm, vec=Vector((0.71, 0.69, 0.64)), verts=bm.verts)
    dome = temp_object("dome", bm, mat, coll, (0, -0.04, 1.70))
    boolean_cut(dome, box_cutter(coll, mat, (-2, 2), (-2, 2), (-1.0, 1.50)))
    dome.data.transform(Matrix.Translation((0, -0.04, 1.70)))
    dome.location = (0, 0, 0)
    b.add_mesh_object(dome, mat)
    bpy.data.objects.remove(dome, do_unlink=True)
    b.frustum((0, -0.04, 1.54), 0.73, 0.72, 0.10, mat, 16, scale=(1.0, 0.97, 1.0))  # 折り返し
    b.ellipsoid((0, -0.04, 2.34), (0.11, 0.11, 0.11), mat, MID)  # ぽんぽん
    return b.to_object(coll)


def build_headacc_ribbon(m, coll):
    b = Builder("HeadAcc_ribbon")
    mat = m["Ribbon"]
    center = Vector((0.30, -0.18, 2.02))
    for side in (-1, 1):
        b.ellipsoid(center + Vector((0.17 * side, 0, 0.02 * side)), (0.17, 0.055, 0.11), mat, MID,
                    (0, 20 * side, 0))
    b.ellipsoid(center, (0.05, 0.05, 0.05), mat, SMALL)
    for side in (-1, 1):
        b.block(center + Vector((0.03 * side, -0.01, -0.09)), (0.025, 0.012, 0.07), mat, (0, 20 * side, 0))
    return b.to_object(coll)


# ---------- face / ear accessories ----------
# メガネは FaceAnchor のローカル座標（canonical face の cm）。目の中心は x=±3.15, 縦 2.6, 奥行き 3.5
EYE_X = 3.15
EYE_Y = 2.62
FRAME_DEPTH = 5.0  # 目の表面（3.5）・眉の盛り上がり（4.5）より手前
TEMPLE_END = (7.6, 2.9, -1.8)  # 耳の付け根


def anchor_point(x, up, depth):
    """canonical (x, y, z) → FaceAnchor ローカルの Blender 座標（奥行きは -Y）"""
    return Vector((x, -depth, up))


def glasses_common(b, m, bridge_half_width):
    mat = m["Frame"]
    b.bar(anchor_point(-bridge_half_width, EYE_Y + 0.5, FRAME_DEPTH + 0.2),
          anchor_point(bridge_half_width, EYE_Y + 0.5, FRAME_DEPTH + 0.2), 0.18, mat)
    for side in (-1, 1):
        start = anchor_point(side * (EYE_X + 2.35), EYE_Y + 0.4, FRAME_DEPTH)
        end = anchor_point(side * TEMPLE_END[0], TEMPLE_END[1], TEMPLE_END[2])
        b.bar(start, end, 0.17, mat)


def build_faceacc_round_glasses(m, coll):
    b = Builder("FaceAcc_round_glasses")
    for side in (-1, 1):
        b.ring(anchor_point(side * EYE_X, EYE_Y, FRAME_DEPTH), 2.25, 0.2, m["Frame"], "XZ", 16)
    glasses_common(b, m, 0.9)
    return b.to_object(coll, space="FaceAnchor")


def build_faceacc_square_glasses(m, coll):
    b = Builder("FaceAcc_square_glasses")
    half_w, half_h, t = 2.45, 1.75, 0.2
    for side in (-1, 1):
        cx = side * EYE_X
        c = lambda dx, dz: anchor_point(cx + dx, EYE_Y + dz, FRAME_DEPTH)
        b.bar(c(-half_w, half_h), c(half_w, half_h), t, m["Frame"])
        b.bar(c(-half_w, -half_h), c(half_w, -half_h), t, m["Frame"])
        b.bar(c(-half_w, -half_h), c(-half_w, half_h), t, m["Frame"])
        b.bar(c(half_w, -half_h), c(half_w, half_h), t, m["Frame"])
    glasses_common(b, m, 0.7)
    return b.to_object(coll, space="FaceAnchor")


def build_earacc_hoop(m, coll):
    b = Builder("EarAcc_hoop")
    for side in (-1, 1):
        b.ring((0.31 * side, -0.23, 1.05), 0.065, 0.012, m["Gold"], "XZ", 12)
    return b.to_object(coll)


def build_earacc_stud(m, coll):
    b = Builder("EarAcc_stud")
    for side in (-1, 1):
        b.ellipsoid((0.30 * side, -0.23, 1.10), (0.032, 0.032, 0.032), m["Gold"], SMALL)
    return b.to_object(coll)


def build():
    coll = reset_scene()
    m = build_materials()
    build_body(m, coll)
    build_bottom(m, coll)
    for top in TOP_IDS:
        globals()[f"build_top_{top}"](m, coll)
    for hair in HAIR_IDS:
        globals()[f"build_hair_{hair}"](m, coll)
    for acc in HEAD_ACC_IDS:
        globals()[f"build_headacc_{acc}"](m, coll)
    for acc in FACE_ACC_IDS:
        globals()[f"build_faceacc_{acc}"](m, coll)
    for acc in EAR_ACC_IDS:
        globals()[f"build_earacc_{acc}"](m, coll)
    bpy.context.scene.view_settings.view_transform = "Standard"
    triangles = sum(len(o.data.polygons) for o in coll.objects)  # 概算（四角は 2 三角）
    print("built", len(coll.objects), "parts, polygons", triangles)


build()
