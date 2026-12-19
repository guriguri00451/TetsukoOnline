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

HAIR_IDS = ["short", "afro", "regent", "chonmage", "mohawk", "moriage", "bald"]
TOP_IDS = ["tshirt", "labcoat", "happi", "montsuki", "jersey", "tuxedo", "spacesuit"]
HEAD_ACC_IDS = ["silkhat", "crown", "hardhat", "catears", "partyhat"]
FACE_ACC_IDS = ["round_glasses", "hana_megane", "star_sunglasses"]
HAND_ACC_IDS = ["bouquet", "sensu", "mic", "temiyage", "bear"]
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
        "Silver": material("Silver", (0.74, 0.76, 0.80), 0.3, 0.7),
        "PenBlue": material("PenBlue", (0.15, 0.30, 0.78), 0.4),
        "HappiBand": material("HappiBand", (0.97, 0.96, 0.92), 0.7),
        "Crest": material("Crest", (0.96, 0.95, 0.92), 0.7),
        "Satin": material("Satin", (0.12, 0.12, 0.15), 0.25),
        "SuitPatch": material("SuitPatch", (0.85, 0.15, 0.18), 0.5),
        "Gold": material("Gold", (0.88, 0.64, 0.22), 0.3, 0.85),
        "Frame": material("Frame", (0.10, 0.09, 0.09), 0.35),
        "SilkHat": material("SilkHat", (0.08, 0.08, 0.09), 0.5),
        "HatBand": material("HatBand", (0.72, 0.12, 0.16), 0.55),
        "Jewel": material("Jewel", (0.85, 0.10, 0.22), 0.25),
        "HardHat": material("HardHat", (0.96, 0.76, 0.10), 0.4),
        "HelmetLamp": material("HelmetLamp", (0.96, 0.96, 0.90), 0.3),
        "CatEar": material("CatEar", (0.90, 0.90, 0.92), 0.8),
        "CatInner": material("CatInner", (0.96, 0.58, 0.68), 0.8),
        "PartyHat": material("PartyHat", (0.28, 0.58, 0.92), 0.6),
        "PartyStripe": material("PartyStripe", (0.98, 0.84, 0.20), 0.6),
        "Pom": material("Pom", (0.95, 0.30, 0.55), 0.8),
        "HairTie": material("HairTie", (0.80, 0.15, 0.20), 0.5),
        "FakeNose": material("FakeNose", (0.92, 0.45, 0.40), 0.5),
        "Mustache": material("Mustache", (0.10, 0.08, 0.07), 0.8),
        "StarLens": material("StarLens", (0.16, 0.10, 0.34), 0.2),
        "StarRim": material("StarRim", (0.95, 0.78, 0.20), 0.3, 0.6),
        "FlowerRed": material("FlowerRed", (0.90, 0.18, 0.26), 0.6),
        "FlowerYellow": material("FlowerYellow", (0.98, 0.82, 0.18), 0.6),
        "FlowerPink": material("FlowerPink", (0.97, 0.55, 0.72), 0.6),
        "Leaf": material("Leaf", (0.22, 0.55, 0.28), 0.7),
        "WrapPaper": material("WrapPaper", (0.97, 0.93, 0.88), 0.7),
        "FanRed": material("FanRed", (0.82, 0.14, 0.18), 0.6),
        "FanGold": material("FanGold", (0.96, 0.80, 0.30), 0.5),
        "FanRib": material("FanRib", (0.40, 0.25, 0.14), 0.7),
        "MicGrip": material("MicGrip", (0.14, 0.14, 0.16), 0.5),
        "MicMetal": material("MicMetal", (0.72, 0.74, 0.78), 0.3, 0.8),
        "BoxPaper": material("BoxPaper", (0.86, 0.66, 0.36), 0.65),
        "BoxRibbon": material("BoxRibbon", (0.78, 0.12, 0.16), 0.5),
        "Noshi": material("Noshi", (0.98, 0.97, 0.94), 0.6),
        "BearFur": material("BearFur", (0.62, 0.40, 0.22), 0.9),
        "BearMuzzle": material("BearMuzzle", (0.90, 0.76, 0.56), 0.9),
        "BearBlack": material("BearBlack", (0.08, 0.06, 0.06), 0.5),
        "BearBow": material("BearBow", (0.85, 0.15, 0.30), 0.6),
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

    def prism(self, points_xz, y_front, thickness, mat):
        """XZ 面の凸／凹多角形を Y 方向（奥）へ厚みだけ押し出した板（星・扇の紙）"""
        verts = [self.bm.verts.new(Vector((x, y_front, z))) for x, z in points_xz]
        face = self.bm.faces.new(verts)
        extruded = bmesh.ops.extrude_face_region(self.bm, geom=[face])
        moved = [e for e in extruded["geom"] if isinstance(e, bmesh.types.BMVert)]
        bmesh.ops.translate(self.bm, verts=moved, vec=(0, thickness, 0))
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        slot = self._slot(mat)
        for f in {f for v in moved + verts for f in v.link_faces}:
            f.material_index = slot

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


def build_top_labcoat(m, coll):
    """白衣：長めの丈、開いた襟、胸ポケットにペン。本体は TopMain（既定は白系を選んでもらう想定）"""
    b = Builder("Top_labcoat")
    torso_shell(b, m["TopMain"], 1.10, 1.04)
    b.frustum((0, 0.03, 0.50), 0.285, 0.27, 0.12, m["TopMain"], 14, scale=(1.0, 0.85, 1.0))  # 裾
    b.frustum((0, -0.01, 0.99), 0.13, 0.10, 0.06, m["TopMain"])
    b.block((0, -0.217, 0.78), (0.008, 0.01, 0.24), m["Silver"])  # 前の合わせ目
    for side in (-1, 1):
        # 襟（Vの開きが正面から見える）
        b.block((0.07 * side, -0.205, 0.86), (0.05, 0.016, 0.12), m["TopMain"], (-8, 22 * side, 22 * side))
        b.block((0.062 * side, -0.218, 0.86), (0.011, 0.006, 0.12), m["Silver"], (-8, 22 * side, 22 * side))
        sleeve(b, m["TopMain"], side, 0.095, 0.078, 1.0, cuff=(0.066, m["TopMain"]))
    # 胸ポケット（縁を固定色にして白地でも見える）＋ペン
    b.block((0.13, -0.216, 0.76), (0.058, 0.008, 0.05), m["Silver"])
    b.block((0.13, -0.222, 0.755), (0.051, 0.006, 0.043), m["TopMain"])
    b.block((0.113, -0.228, 0.80), (0.008, 0.008, 0.04), m["PenBlue"])
    b.block((0.136, -0.228, 0.80), (0.008, 0.008, 0.04), m["HatBand"])
    return b.to_object(coll)


def build_top_happi(m, coll):
    """法被：襟の帯が前を V 字に下りる、半袖の広い袖、裾の帯"""
    b = Builder("Top_happi")
    torso_shell(b, m["TopMain"], 1.06, 1.0)
    b.frustum((0, -0.01, 0.99), 0.125, 0.10, 0.06, m["TopMain"])
    b.frustum((0, 0.03, 0.52), 0.275, 0.27, 0.07, m["HappiBand"], 14, scale=(1.0, 0.85, 1.0))  # 裾の帯
    for side in (-1, 1):
        # 襟の帯：首元から胸の中央へ斜めに下りる太い白帯
        b.block((0.075 * side, -0.208, 0.88), (0.032, 0.014, 0.17), m["HappiBand"], (-6, 22 * side, 24 * side))
        sleeve(b, m["TopMain"], side, 0.095, 0.092, 0.45)
        shoulder, elbow = mirrored(SHOULDER, side), mirrored(ELBOW, side)
        end = shoulder.lerp(elbow, 0.75)
        b.limb(end, end.lerp(elbow, 0.1), 0.099, 0.099, m["HappiBand"], 10)  # 袖口の帯
    b.block((0, -0.222, 0.60), (0.20, 0.010, 0.018), m["HappiBand"])  # 腰の帯
    return b.to_object(coll)


def build_top_montsuki(m, coll):
    """紋付き：広い袖の羽織、胸の左右と前に白い紋、胸の紐"""
    b = Builder("Top_montsuki")
    torso_shell(b, m["TopMain"], 1.10, 1.03)
    b.frustum((0, -0.01, 0.99), 0.135, 0.10, 0.07, m["TopMain"])
    b.frustum((0, 0.03, 0.50), 0.285, 0.27, 0.10, m["TopMain"], 14, scale=(1.0, 0.85, 1.0))
    for side in (-1, 1):
        sleeve(b, m["TopMain"], side, 0.095, 0.092, 1.0, cuff=(0.075, m["TopMain"]))
        # 紋（白い円盤に黒い丸を抜いた形を、円盤＋小円盤で表す）
        b.frustum((0.125 * side, -0.215, 0.84), 0.058, 0.058, 0.012, m["Crest"], 14, rotation=(90, 0, 0))
        b.frustum((0.125 * side, -0.222, 0.84), 0.035, 0.035, 0.008, m["TopMain"], 12, rotation=(90, 0, 0))
        b.frustum((0.125 * side, -0.226, 0.84), 0.019, 0.019, 0.006, m["Crest"], 8, rotation=(90, 0, 0))
    b.frustum((0, -0.222, 0.68), 0.045, 0.045, 0.012, m["Crest"], 14, rotation=(90, 0, 0))
    b.frustum((0, -0.228, 0.68), 0.027, 0.027, 0.008, m["TopMain"], 12, rotation=(90, 0, 0))
    b.block((0, -0.222, 0.90), (0.075, 0.008, 0.014), m["Crest"])  # 羽織の紐
    for side in (-1, 1):
        b.ellipsoid((0.075 * side, -0.226, 0.90), (0.017, 0.01, 0.017), m["Crest"], SMALL)
    return b.to_object(coll)


def build_top_jersey(m, coll):
    """ジャージ：立ち襟とジッパー、胸と袖の白いライン"""
    b = Builder("Top_jersey")
    torso_shell(b, m["TopMain"], 1.07, 1.02)
    b.frustum((0, -0.01, 1.00), 0.14, 0.12, 0.10, m["TopMain"], 12)  # 立ち襟
    b.frustum((0, -0.01, 0.52), 0.275, 0.27, 0.05, m["TopMain"], 14, scale=(1.0, 0.85, 1.0))
    b.block((0, -0.225, 0.76), (0.008, 0.008, 0.25), m["Silver"])  # ジッパー
    for side in (-1, 1):
        sleeve(b, m["TopMain"], side, 0.088, 0.072, 1.0, cuff=(0.066, m["TopMain"]))
        # 胸の脇から袖へ続く白いライン（3 本線の 2 本）
        for dx in (0.185, 0.215):
            b.block((dx * side, -0.145, 0.78), (0.009, 0.045, 0.22), m["ShirtWhite"], (0, 0, -8 * side))
    for side in (-1, 1):
        shoulder, elbow, wrist = (mirrored(p, side) for p in (SHOULDER, ELBOW, WRIST))
        for t0, t1 in ((0.25, 0.3), (0.35, 0.4)):
            b.limb(shoulder.lerp(elbow, t0), shoulder.lerp(elbow, t1), 0.093, 0.092, m["ShirtWhite"], 10)
        for t0, t1 in ((0.2, 0.27), (0.35, 0.42)):
            b.limb(elbow.lerp(wrist, t0), elbow.lerp(wrist, t1), 0.080, 0.079, m["ShirtWhite"], 10)
    b.frustum((0, -0.01, 1.045), 0.125, 0.125, 0.014, m["ShirtWhite"], 12)  # 襟の白い縁
    return b.to_object(coll)


def build_top_tuxedo(m, coll):
    """タキシード：黒い上着（TopMain）、白いシャツ、光る襟、蝶ネクタイ"""
    b = Builder("Top_tuxedo")
    torso_shell(b, m["TopMain"], 1.08, 1.03)
    b.frustum((0, -0.01, 0.99), 0.135, 0.095, 0.07, m["TopMain"])
    b.ellipsoid((0, -0.165, 0.84), (0.095, 0.05, 0.17), m["ShirtWhite"], MID)  # 胸元のシャツ
    for side in (-1, 1):
        b.block((0.085 * side, -0.205, 0.83), (0.04, 0.014, 0.15), m["Satin"], (-8, 16 * side, 0))  # サテンの襟
        sleeve(b, m["TopMain"], side, 0.085, 0.07, 1.0, cuff=(0.064, m["ShirtWhite"]))
        b.ellipsoid((0.045 * side, -0.236, 0.70), (0.014, 0.008, 0.014), m["Satin"], SMALL)  # ボタン
        # 蝶ネクタイ（左右の羽）
        b.block((0.058 * side, -0.222, 0.815), (0.052, 0.016, 0.036), m["HatBand"], (0, 0, -22 * side))
    b.ellipsoid((0, -0.228, 0.815), (0.024, 0.02, 0.024), m["HatBand"], SMALL)  # 結び目
    return b.to_object(coll)


def build_top_spacesuit(m, coll):
    """宇宙服：ぶ厚い胴と袖、首のリング、胸の操作パネル、肩と手首の金具"""
    b = Builder("Top_spacesuit")
    torso_shell(b, m["TopMain"], 1.16, 1.06)
    b.frustum((0, -0.01, 1.00), 0.15, 0.13, 0.08, m["TopMain"], 12)
    b.frustum((0, -0.02, 0.875), 0.225, 0.225, 0.06, m["Silver"], 16, scale=(1.0, 0.9, 1.0))  # 首のリング
    b.frustum((0, -0.02, 0.835), 0.232, 0.232, 0.03, m["SuitPatch"], 16, scale=(1.0, 0.9, 1.0))
    b.block((0, -0.255, 0.78), (0.11, 0.016, 0.075), m["Silver"])  # 胸パネル
    for i, mat in enumerate((m["HatBand"], m["PenBlue"], m["Gold"])):
        b.ellipsoid((-0.055 + i * 0.055, -0.272, 0.79), (0.017, 0.01, 0.017), mat, SMALL)
    b.block((0, -0.272, 0.75), (0.07, 0.006, 0.01), m["Frame"])
    for side in (-1, 1):
        sleeve(b, m["TopMain"], side, 0.105, 0.09, 1.0)
        shoulder = mirrored(SHOULDER, side)
        b.frustum(shoulder + Vector((0.01 * side, 0, 0.0)), 0.115, 0.115, 0.03, m["Silver"], 12,
                  rotation=(0, 90, 0))  # 肩のリング
        wrist = mirrored(WRIST, side)
        b.limb(wrist.lerp(mirrored(ELBOW, side), 0.12), wrist.lerp(mirrored(ELBOW, side), 0.02),
               0.075, 0.075, m["Silver"], 12)  # 手首の金具
    return b.to_object(coll)


# ---------- hair ----------
# hatLift: 帽子類を short の位置からどれだけ上げれば、その髪の上に乗るか（m・Head ローカルで上方向）。
# 値は各髪の頂上（short の頂上は z≒2.0）から決めた。short と bald は 0（bald は頭の高さを short に合わせてある）
HAT_LIFTS = {
    "short": 0.0, "afro": 0.5, "regent": 0.4, "chonmage": 0.4, "mohawk": 0.55, "moriage": 1.05, "bald": 0.0,
}

# 頭皮（bald・ちょんまげ・モヒカンの土台）。高さを short と揃えて、帽子が浮かないようにする
SCALP_CENTER = Vector((0, -0.05, 1.52))
SCALP_RADII = (0.46, 0.46, 0.45)
SCALP_BOTTOM_Z = 1.12


def build_hair_short(m, coll):
    b = Builder("Hair_short")
    # 耳と顔の縁が見えるよう、他の髪型より小さく短く切る。帽子類の基準の髪
    windowed_shell(b, coll, m["Hair"], Vector((0, -0.05, 1.55)), (0.50, 0.50, 0.45), 1.30)
    return b.to_object(coll, hatLift=HAT_LIFTS["short"])


def build_hair_afro(m, coll):
    b = Builder("Hair_afro")
    # 徹子の髪（殻の半径 0.6）に張り合う大きさ。正面で頭の左右・上へ大きくはみ出す丸
    windowed_shell(b, coll, m["Hair"], Vector((0, 0.0, 1.72)), (0.88, 0.80, 0.80), 1.22, (20, 12))
    return b.to_object(coll, hatLift=HAT_LIFTS["afro"])


def build_hair_regent(m, coll):
    b = Builder("Hair_regent")
    # サイドは short と同じ寸法で頭に沿わせる（横に膨らませない）
    windowed_shell(b, coll, m["Hair"], Vector((0, -0.05, 1.55)), (0.50, 0.50, 0.45), 1.30)
    # リーゼント（ポンパドール）：頭頂から額の前へ、頭より幅広の高い丸い山を庇のように張り出す
    b.ellipsoid((0, -0.36, 2.04), (0.56, 0.46, 0.36), m["Hair"], BIG, (-12, 0, 0))
    b.ellipsoid((0, -0.66, 1.80), (0.50, 0.22, 0.20), m["Hair"], BIG)  # 額の上に巻いた先端
    return b.to_object(coll, hatLift=HAT_LIFTS["regent"])


def build_hair_chonmage(m, coll):
    b = Builder("Hair_chonmage")
    windowed_shell(b, coll, m["Skin"], SCALP_CENTER, SCALP_RADII, SCALP_BOTTOM_Z, MID)  # 剃った頭皮
    for side in (-1, 1):  # 側面と後ろだけ髪が残る
        b.ellipsoid((0.45 * side, 0.0, 1.38), (0.08, 0.27, 0.20), m["Hair"], MID)
    b.ellipsoid((0, 0.30, 1.42), (0.38, 0.17, 0.24), m["Hair"], MID)
    b.limb((0, 0.05, 1.93), (0, 0.0, 2.24), 0.075, 0.065, m["Hair"], 8)  # 髷の根元
    b.frustum((0, 0.03, 2.03), 0.09, 0.09, 0.05, m["HairTie"], 8)
    b.ellipsoid((0, -0.10, 2.30), (0.11, 0.27, 0.07), m["Hair"], MID, (-18, 0, 0))  # 前へ折り返した髷
    return b.to_object(coll, hatLift=HAT_LIFTS["chonmage"])


def build_hair_mohawk(m, coll):
    b = Builder("Hair_mohawk")
    windowed_shell(b, coll, m["Skin"], SCALP_CENTER, SCALP_RADII, SCALP_BOTTOM_Z, MID)
    # 頭頂を前→後ろへ走る逆立った列。正面では中央の細い高い塔に見える
    for y, height in ((-0.34, 0.46), (-0.20, 0.56), (-0.06, 0.62), (0.08, 0.60), (0.22, 0.56), (0.36, 0.48)):
        ratio = (y - SCALP_CENTER.y) / SCALP_RADII[1]
        surface = SCALP_CENTER.z + SCALP_RADII[2] * math.sqrt(max(1 - ratio * ratio, 0.0))
        base = surface - 0.06
        b.frustum((0, y, base + (height + 0.06) / 2), 0.24, 0.09, height + 0.06, m["Hair"], 6,
                  scale=(1.0, 0.8, 1.0))
    return b.to_object(coll, hatLift=HAT_LIFTS["mohawk"])


def build_hair_moriage(m, coll):
    b = Builder("Hair_moriage")
    windowed_shell(b, coll, m["Hair"], Vector((0, -0.02, 1.55)), (0.60, 0.58, 0.50), 1.20)
    # 盛り髪：3 段に積み上げた塔と、左右の巻き
    b.ellipsoid((0, 0.0, 2.30), (0.54, 0.50, 0.34), m["Hair"], BIG)
    b.ellipsoid((0, 0.02, 2.66), (0.38, 0.36, 0.30), m["Hair"], BIG)
    b.ellipsoid((0, 0.03, 2.94), (0.22, 0.21, 0.20), m["Hair"], MID)
    for side in (-1, 1):
        b.ellipsoid((0.56 * side, 0.0, 1.50), (0.15, 0.25, 0.30), m["Hair"], MID)
        b.ellipsoid((0.46 * side, 0.02, 2.05), (0.16, 0.22, 0.20), m["Hair"], MID)
    return b.to_object(coll, hatLift=HAT_LIFTS["moriage"])


def build_hair_bald(m, coll):
    # 髪の代わりに肌色の頭（色は Skin に追従する）。窓は他の髪型と同じ
    b = Builder("Hair_bald")
    windowed_shell(b, coll, m["Skin"], SCALP_CENTER, SCALP_RADII, SCALP_BOTTOM_Z, MID)
    return b.to_object(coll, hatLift=HAT_LIFTS["bald"])


# ---------- head accessories ----------
# 帽子類は short の頂上（z≒2.0）に乗る位置・大きさで作る。ほかの髪には hatLift の分だけ上げて使う
HAT_CENTER_Y = -0.05


def add_dome(b, coll, mat, center, radii, cut_z):
    """楕円体の上半分（cut_z より上）を b に足す"""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
    dome = temp_object("dome", bm, mat, coll, center)
    boolean_cut(dome, box_cutter(coll, mat, (-3, 3), (-3, 3), (-3.0, cut_z)))
    dome.data.transform(Matrix.Translation(center))
    dome.location = (0, 0, 0)
    b.add_mesh_object(dome, mat)
    bpy.data.objects.remove(dome, do_unlink=True)


def build_headacc_silkhat(m, coll):
    b = Builder("HeadAcc_silkhat")
    y = HAT_CENTER_Y
    b.frustum((0, y, 1.94), 0.58, 0.58, 0.05, m["SilkHat"], 16, scale=(1.0, 0.95, 1.0))  # つば
    b.frustum((0, y, 2.30), 0.37, 0.33, 0.70, m["SilkHat"], 16)
    b.frustum((0, y, 2.05), 0.375, 0.37, 0.12, m["HatBand"], 16)
    return b.to_object(coll)


def build_headacc_crown(m, coll):
    b = Builder("HeadAcc_crown")
    y = HAT_CENTER_Y
    b.frustum((0, y, 2.0), 0.37, 0.39, 0.16, m["Gold"], 12)
    points = 6
    for i in range(points):
        angle = math.pi / 2 + 2 * math.pi * i / points  # 1 本が正面（-Y）を向く
        x, py = 0.37 * math.cos(angle), y - 0.37 * math.sin(angle)
        b.frustum((x, py, 2.19), 0.10, 0.0, 0.26, m["Gold"], 4)
        b.ellipsoid((x, py, 2.33), (0.04, 0.04, 0.04), m["Jewel"], SMALL)
    b.ellipsoid((0, y - 0.39, 2.0), (0.06, 0.04, 0.06), m["Jewel"], SMALL)
    return b.to_object(coll)


def build_headacc_hardhat(m, coll):
    b = Builder("HeadAcc_hardhat")
    y = HAT_CENTER_Y
    add_dome(b, coll, m["HardHat"], (0, y, 1.84), (0.53, 0.55, 0.42), 1.78)
    b.frustum((0, y, 1.80), 0.57, 0.57, 0.05, m["HardHat"], 16, scale=(1.0, 0.97, 1.0))
    b.ellipsoid((0, y - 0.58, 1.80), (0.36, 0.30, 0.03), m["HardHat"], MID, (-6, 0, 0))  # ひさし
    b.block((0, y, 2.23), (0.05, 0.40, 0.07), m["HardHat"])  # 中央の稜線
    b.ellipsoid((0, y - 0.52, 2.0), (0.10, 0.06, 0.07), m["HelmetLamp"], SMALL)
    return b.to_object(coll)


def build_headacc_catears(m, coll):
    b = Builder("HeadAcc_catears")
    y = HAT_CENTER_Y
    for side in (-1, 1):
        # 4 角すいを前後に潰して、正面から三角の耳に見せる
        tilt = (0, 18 * side, 0)
        b.frustum((0.31 * side, y, 2.12), 0.20, 0.0, 0.40, m["CatEar"], 4, scale=(1.0, 0.45, 1.0), rotation=tilt)
        b.frustum((0.31 * side, y - 0.05, 2.09), 0.12, 0.0, 0.30, m["CatInner"], 4, scale=(1.0, 0.4, 1.0),
                  rotation=tilt)
    # 耳の間をつなぐカチューシャ（頭頂のカーブに沿わせる）
    steps = 8
    previous = None
    for i in range(steps + 1):
        phi = math.radians(-66 + 132 * i / steps)
        point = Vector((0.54 * math.sin(phi), y, 1.55 + 0.47 * math.cos(phi)))
        if previous is not None:
            b.limb(previous, point, 0.035, 0.035, m["CatEar"], 6)
        previous = point
    return b.to_object(coll)


def build_headacc_partyhat(m, coll):
    b = Builder("HeadAcc_partyhat")
    y = HAT_CENTER_Y
    base_z, height, base_radius = 1.92, 0.78, 0.30

    def radius_at(h):
        return base_radius * (1 - h / height) + 0.012

    b.frustum((0, y, base_z + height / 2), base_radius, 0.012, height, m["PartyHat"], 10)
    for h in (0.22, 0.46):  # しま模様
        b.frustum((0, y, base_z + h), radius_at(h - 0.045), radius_at(h + 0.045), 0.09, m["PartyStripe"], 10)
    b.frustum((0, y, base_z + 0.015), base_radius + 0.015, base_radius + 0.015, 0.03, m["PartyStripe"], 10)
    b.ellipsoid((0, y, base_z + height + 0.02), (0.07, 0.07, 0.07), m["Pom"], MID)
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


def build_faceacc_hana_megane(m, coll):
    """丸メガネ＋大きな鼻＋ひげ。鼻・ひげは顔の映像（鼻の高さ約 5）より手前へ出す"""
    b = Builder("FaceAcc_hana_megane")
    for side in (-1, 1):
        b.ring(anchor_point(side * EYE_X, EYE_Y, FRAME_DEPTH), 2.25, 0.2, m["Frame"], "XZ", 16)
    glasses_common(b, m, 0.9)
    b.ellipsoid(anchor_point(0, -0.2, 7.2), (2.4, 2.3, 2.3), m["FakeNose"], MID)
    for side in (-1, 1):
        b.ellipsoid(anchor_point(side * 2.7, -3.1, 6.0), (2.9, 1.0, 0.8), m["Mustache"], SMALL,
                    rotation=(0, -18 * side, 0))
    return b.to_object(coll, space="FaceAnchor")


def star_points(center_x, center_z, outer, inner_ratio=0.5, points=5):
    result = []
    for i in range(points * 2):
        radius = outer if i % 2 == 0 else outer * inner_ratio
        angle = math.pi / 2 + math.pi * i / points
        result.append((center_x + radius * math.cos(angle), center_z + radius * math.sin(angle)))
    return result


def build_faceacc_star_sunglasses(m, coll):
    b = Builder("FaceAcc_star_sunglasses")
    for side in (-1, 1):
        cx = side * EYE_X
        # 金の縁（大）の手前に濃色のレンズ（小）を重ねる
        b.prism(star_points(cx, EYE_Y, 3.3), -FRAME_DEPTH, 0.5, m["StarRim"])
        b.prism(star_points(cx, EYE_Y, 2.55), -FRAME_DEPTH - 0.15, 0.5, m["StarLens"])
    b.bar(anchor_point(-EYE_X + 1.2, EYE_Y + 0.5, FRAME_DEPTH + 0.2),
          anchor_point(EYE_X - 1.2, EYE_Y + 0.5, FRAME_DEPTH + 0.2), 0.2, m["StarRim"])
    for side in (-1, 1):
        start = anchor_point(side * (EYE_X + 2.7), EYE_Y + 0.3, FRAME_DEPTH)
        end = anchor_point(side * TEMPLE_END[0], TEMPLE_END[1], TEMPLE_END[2])
        b.bar(start, end, 0.17, m["StarRim"])
    return b.to_object(coll, space="FaceAnchor")


# ---------- hand accessories ----------
# 膝の上で組んだ手（WRIST の先、約 (0, -0.40, 0.60)）に持たせる。Torso の子なので体型と一緒に動く
HAND_CENTER = Vector((0.0, -0.43, 0.60))
# 正面のバストアップ（腰から上）でも何か分かるよう、手元を軸に大きめへ拡大して焼き込む
HAND_ACC_SCALE = 1.3


def enlarge_about_hands(obj):
    obj.data.transform(Matrix.Translation(HAND_CENTER) @ Matrix.Scale(HAND_ACC_SCALE, 4)
                       @ Matrix.Translation(-HAND_CENTER))
    return obj


def build_handacc_bouquet(m, coll):
    b = Builder("HandAcc_bouquet")
    cx, cy, cz = HAND_CENTER
    # 包み紙（下すぼまりの円錐）と緑の茎・葉、上に花
    b.frustum((cx, cy, cz + 0.12), 0.03, 0.15, 0.24, m["WrapPaper"], 10)
    b.frustum((cx, cy, cz + 0.015), 0.025, 0.04, 0.04, m["Leaf"], 8)
    for dx, dz, mat in ((-0.09, 0.31, "FlowerRed"), (0.09, 0.31, "FlowerYellow"), (0.0, 0.34, "FlowerPink"),
                        (-0.05, 0.27, "FlowerYellow"), (0.05, 0.27, "FlowerRed")):
        b.ellipsoid((cx + dx, cy - 0.03, cz + dz), (0.055, 0.04, 0.055), m[mat], MID)
    for dx in (-0.14, 0.14):
        b.ellipsoid((cx + dx, cy - 0.01, cz + 0.25), (0.05, 0.02, 0.025), m["Leaf"], SMALL,
                    rotation=(0, 30 * math.copysign(1, dx), 0))
    return b.to_object(coll)


def build_handacc_sensu(m, coll):
    """開いた扇子。要を手元に置き、赤と金の紙を扇形に広げて正面へ向ける"""
    b = Builder("HandAcc_sensu")
    pivot = Vector((HAND_CENTER.x, HAND_CENTER.y - 0.02, HAND_CENTER.z - 0.02))
    radius, half_span, blades = 0.34, 78, 5
    inner = 0.05
    step = 2 * half_span / blades
    for i in range(blades):
        a0 = math.radians(-half_span + step * i)
        a1 = math.radians(-half_span + step * (i + 1))
        mat = m["FanRed"] if i % 2 == 0 else m["FanGold"]
        outer0 = (pivot.x + radius * math.sin(a0), pivot.z + radius * math.cos(a0))
        outer1 = (pivot.x + radius * math.sin(a1), pivot.z + radius * math.cos(a1))
        inner1 = (pivot.x + inner * math.sin(a1), pivot.z + inner * math.cos(a1))
        inner0 = (pivot.x + inner * math.sin(a0), pivot.z + inner * math.cos(a0))
        b.prism([inner0, outer0, outer1, inner1], pivot.y, 0.008, mat)
    for i in (0, blades):
        angle = math.radians(-half_span + step * i)
        tip = (pivot.x + (radius + 0.01) * math.sin(angle), pivot.y, pivot.z + (radius + 0.01) * math.cos(angle))
        b.bar((pivot.x, pivot.y, pivot.z - 0.03), tip, 0.011, m["FanRib"])
    b.ellipsoid((pivot.x, pivot.y, pivot.z), (0.02, 0.02, 0.02), m["FanRib"], SMALL)
    return b.to_object(coll)


def build_handacc_mic(m, coll):
    """立てて持つマイク。握りの上に網目の丸い頭"""
    b = Builder("HandAcc_mic")
    cx, cy, cz = HAND_CENTER
    b.frustum((cx, cy, cz + 0.07), 0.02, 0.028, 0.26, m["MicGrip"], 10)
    b.frustum((cx, cy, cz + 0.205), 0.034, 0.034, 0.02, m["MicMetal"], 10)
    b.ellipsoid((cx, cy, cz + 0.275), (0.062, 0.062, 0.066), m["MicMetal"], MID)
    b.frustum((cx, cy, cz + 0.268), 0.064, 0.064, 0.016, m["MicGrip"], 10)
    return b.to_object(coll)


def build_handacc_temiyage(m, coll):
    """菓子折り。胸の前に立てて抱える角箱に、赤い掛け紐と白い熨斗"""
    b = Builder("HandAcc_temiyage")
    cx, cy, cz = HAND_CENTER
    center = (cx, cy - 0.02, cz + 0.11)
    b.block(center, (0.17, 0.04, 0.11), m["BoxPaper"])
    b.block((cx, cy - 0.062, cz + 0.11), (0.012, 0.002, 0.112), m["BoxRibbon"])
    b.block((cx, cy - 0.062, cz + 0.11), (0.172, 0.002, 0.012), m["BoxRibbon"])
    b.block((cx - 0.065, cy - 0.066, cz + 0.17), (0.04, 0.003, 0.03), m["Noshi"])
    b.block((cx - 0.065, cy - 0.070, cz + 0.17), (0.012, 0.002, 0.012), m["BoxRibbon"])
    return b.to_object(coll)


def build_handacc_bear(m, coll):
    """膝の上に座らせたくまのぬいぐるみ。顔を正面へ向ける"""
    b = Builder("HandAcc_bear")
    cx, cy, cz = HAND_CENTER
    fur, muzzle, black = m["BearFur"], m["BearMuzzle"], m["BearBlack"]
    b.ellipsoid((cx, cy, cz + 0.08), (0.10, 0.08, 0.11), fur, MID)
    b.ellipsoid((cx, cy - 0.06, cz + 0.07), (0.06, 0.03, 0.07), muzzle, SMALL)
    head_z = cz + 0.25
    b.ellipsoid((cx, cy, head_z), (0.095, 0.08, 0.085), fur, MID)
    b.ellipsoid((cx, cy - 0.065, head_z - 0.015), (0.04, 0.03, 0.03), muzzle, SMALL)
    b.ellipsoid((cx, cy - 0.092, head_z - 0.003), (0.014, 0.01, 0.01), black, SMALL)
    for side in (-1, 1):
        b.ellipsoid((cx + 0.075 * side, cy - 0.01, head_z + 0.075), (0.035, 0.03, 0.035), fur, SMALL)
        b.ellipsoid((cx + 0.04 * side, cy - 0.07, head_z + 0.025), (0.012, 0.01, 0.014), black, SMALL)
        b.ellipsoid((cx + 0.12 * side, cy - 0.01, cz + 0.12), (0.035, 0.035, 0.07), fur, SMALL,
                    rotation=(0, 20 * side, 0))
        b.ellipsoid((cx + 0.06 * side, cy - 0.03, cz - 0.01), (0.04, 0.05, 0.035), fur, SMALL)
    b.ellipsoid((cx, cy - 0.04, cz + 0.17), (0.04, 0.015, 0.02), m["BearBow"], SMALL)
    return b.to_object(coll)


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
    for acc in HAND_ACC_IDS:
        enlarge_about_hands(globals()[f"build_handacc_{acc}"](m, coll))
    bpy.context.scene.view_settings.view_transform = "Standard"
    triangles = sum(len(o.data.polygons) for o in coll.objects)  # 概算（四角は 2 三角）
    print("built", len(coll.objects), "parts, polygons", triangles)


build()
