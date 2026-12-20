"""guest_parts.blend に Armature（ボーン）を足し、Body / Bottom / Top_* にウェイトを塗る。何回実行しても同じ結果になる。

使い方（リポジトリのルートで。実行後に .blend を保存する）:
  /Applications/Blender.app/Contents/MacOS/Blender -b web/assets/GuestV1/guest_parts.blend \
    --python web/assets/GuestV1/rig_guest_parts.py \
    --python-expr "import bpy; bpy.ops.wm.save_mainfile()"

ボーンは全て「真上（+Z）向き・ロール 0」で作る。glTF エクスポータは Blender のボーン座標をそのまま子ノードのローカルにし、
ルートのボーンにだけ Z-up→Y-up の -90°X を掛ける。上向き・ロール 0 のボーンはレスト回転が +90°X なので、ちょうど打ち消し合い、
glb のボーンノードは回転が単位（ローカルの +Y が上）になる。Head の子ノードを applyGuestLook が position.y で上げる（hatLift）ので、
ここが崩れると帽子が横へずれる。他の向きで作らないこと。
ボーン名は `Thigh_L` のように `_` 区切り。three.js はノード名から `.` を取り除く（`Thigh.L` が `ThighL` になる）ため。
ボーンの長さは見た目だけで、スキンには関係しない。
"""

import math

import bpy
from mathutils import Vector

COLLECTION = "GuestV1"
ARMATURE_NAME = "Armature"
# Torso・体型スケールの軸と同じ。Armature をここに置き、書き出し後の Armature ノードのスケールで体型・身長を表す
RIG_PIVOT = Vector((0.0, -0.02, 0.0))
BONE_DISPLAY_LENGTH = 0.08
SKINNED_PATTERN = ("Body", "Bottom", "Top_")
MAX_INFLUENCES = 3
# 重みは距離の -WEIGHT_POWER 乗。大きいほど境目が硬く、関節の近くだけ混ざる
WEIGHT_POWER = 4.0
# 骨から半径 radius 以内は「その骨の肉の内側」とみなして距離 0（実際は最小距離）に丸める
MIN_DISTANCE = 0.02

SHOULDER = Vector((0.24, 0.03, 0.91))
ELBOW = Vector((0.31, -0.08, 0.68))
HAND_TIP = Vector((0.07, -0.45, 0.60))


def side_point(point, side):
    return Vector((point.x * side, point.y, point.z))


# (name, parent, head, tail(=スキン計算に使う関節の先), radius)
# 座り姿勢（メッシュを作った姿勢）がレストポーズ。head は関節の位置で、書き出し後のノードの位置になる
def bone_table():
    bones = [
        ("Hips", None, Vector((0, -0.02, 0.50)), Vector((0, -0.02, 0.58)), 0.10),
        ("Spine", "Hips", Vector((0, 0.0, 0.58)), Vector((0, -0.03, 1.05)), 0.22),
        ("Neck", "Spine", Vector((0, -0.03, 1.05)), Vector((0, -0.03, 1.20)), 0.06),
        ("Head", "Neck", Vector((0, -0.03, 1.20)), Vector((0, -0.03, 1.40)), 0.0),
    ]
    for side, suffix in ((1, "L"), (-1, "R")):  # Blender では正面（-Y）を向いた左手が +X
        hip = Vector((0.10 * side, -0.05, 0.50))
        knee = Vector((0.12 * side, -0.52, 0.50))
        ankle = Vector((0.12 * side, -0.58, 0.09))
        toe = Vector((0.12 * side, -0.70, 0.035))
        bones += [
            (f"Thigh_{suffix}", "Hips", hip, knee, 0.12),
            (f"Shin_{suffix}", f"Thigh_{suffix}", knee, ankle, 0.07),
            (f"Foot_{suffix}", f"Shin_{suffix}", ankle, toe, 0.05),
            (f"UpperArm_{suffix}", "Spine", side_point(SHOULDER, side), side_point(ELBOW, side), 0.05),
            (f"Forearm_{suffix}", f"UpperArm_{suffix}", side_point(ELBOW, side), side_point(HAND_TIP, side), 0.05),
        ]
    return bones


def distance_to_segment(point, start, end):
    axis = end - start
    length_squared = axis.length_squared
    t = 0.0 if length_squared == 0 else max(0.0, min(1.0, (point - start).dot(axis) / length_squared))
    return (point - (start + axis * t)).length


def remove_existing_rig(collection):
    for obj in list(bpy.data.objects):
        if obj.type == "ARMATURE":
            bpy.data.objects.remove(obj, do_unlink=True)
    for armature in list(bpy.data.armatures):
        bpy.data.armatures.remove(armature)
    for obj in collection.objects:
        if obj.type == "MESH":
            obj.vertex_groups.clear()
            for modifier in [m for m in obj.modifiers if m.type == "ARMATURE"]:
                obj.modifiers.remove(modifier)


def create_armature(collection, bones):
    data = bpy.data.armatures.new(ARMATURE_NAME)
    armature = bpy.data.objects.new(ARMATURE_NAME, data)
    armature.location = RIG_PIVOT
    collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    # edit_bones を触るには Edit モードが要る。bpy.ops.object.mode_set は context 依存だが armature を active にしてあれば通る
    bpy.ops.object.mode_set(mode="EDIT")
    edit_bones = data.edit_bones
    for name, parent, head, _tail, _radius in bones:
        edit_bone = edit_bones.new(name)
        edit_bone.head = head - RIG_PIVOT
        edit_bone.tail = edit_bone.head + Vector((0, 0, BONE_DISPLAY_LENGTH))
        edit_bone.roll = 0.0
        if parent:
            edit_bone.parent = edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return armature


# ---------- ウェイト ----------
# 方針：
#  1. 一番近い骨（半径ぶん内側に丸めた距離）を主骨にする。左右の腕・脚は混ぜない
#  2. 主骨と親（または子）の間は、関節の面をまたぐ幅 w でなめらかに切り替える（距離の冪乗だと関節で急に切り替わり、皮が裂ける）
#  3. 腰まわり（ズボンの太もも付け根のふくらみ・服の裾）は、座り姿勢だと膝の上に広がる板なので、前側ほど腿の骨に付ける。
#     立つと腿と一緒に下へ垂れ、腰に残る部分は Hips のまま。後ろ側は Hips
#  4. 同じ位置の頂点は、体でも服でも同じウェイトになる（位置だけで決まる）。影響する骨は最大 MAX_INFLUENCES 本
ARM_BONE_PREFIXES = ("UpperArm", "Forearm")
# 胴の楕円体（build_guest_parts.py の TORSO_CENTER・TORSO_RADII）。服・体の頂点が胴の外にあるかの判定に使う
TORSO_CENTER = Vector((0.0, 0.03, 0.76))
TORSO_RADII = Vector((0.25, 0.20, 0.26))
TORSO_OUTSIDE_NORM = 1.3
# 胴の殻（服の身頃）はほぼ 1.0〜1.1。これより外の頂点だけが腕の骨を主骨の候補にできる（袖と身頃の境の肩は 1.15 付近）
ARM_ELIGIBLE_NORM = 1.15
SLEEVE_MAX_CENTER_DISTANCE = 0.09
# 胴の外にあって腕の骨の近くにある頂点（袖・手）は、膝の上の腿に取られないよう腕の骨だけで決める
ARM_CAPTURE_BODY_DISTANCE = 0.25  # Body は首・腕・手だけなので広く取る（手の先の尖った端が腿に引かれない）
ARM_CAPTURE_SLEEVE_DISTANCE = 0.12  # 服は袖だけ。広く取ると腹の前の身頃が前腕に引かれて裂ける
# 腿の骨の肉（半径）。この内側のズボンの頂点は腿の筒、外側は腰のふくらみ
THIGH_FLESH_RADIUS = 0.115
SKIRT_MAX_Z = 0.58  # 服でこの高さ未満の（腕でない）頂点は裾として腰の規則で決める
# ただし島（独立パーツ）の重心がこの高さ未満のものだけ。身頃やラペルは胸まで続く 1 枚なので、裾だけ腿に付けると引き伸ばされる
SKIRT_ISLAND_MAX_Z = 0.62
PELVIS_MIN_Z = 0.36  # ズボンでこの高さ未満は脛・靴
# 腰の規則：y が前（-）なほど腿。LEG_FRONT_Y で腿に 0%、LEG_FRONT_Y - LEG_FRONT_SPAN で 100%
LEG_FRONT_Y = 0.02
LEG_FRONT_SPAN = 0.16
LEG_SPLIT_X = 0.05  # 中央線の左右の切り替え幅（±）
# 関節をまたぐ幅（片側）。この幅で主骨と隣の骨が混ざる
JOINT_HALF_WIDTH = {
    "Spine": 0.07, "Neck": 0.05,
    "Thigh_L": 0.06, "Thigh_R": 0.06, "Shin_L": 0.07, "Shin_R": 0.07, "Foot_L": 0.04, "Foot_R": 0.04,
    "UpperArm_L": 0.06, "UpperArm_R": 0.06, "Forearm_L": 0.05, "Forearm_R": 0.05,
}  # fmt: skip
JOINT_RADIUS = 0.18  # 関節からこの距離より遠い頂点は混ぜない（面は無限に広いので、胴の真ん中などを巻き込まないため）


def smoothstep(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def torso_norm(point):
    local = point - TORSO_CENTER
    return math.sqrt(sum((local[i] / TORSO_RADII[i]) ** 2 for i in range(3)))


def build_joints(bones):
    """骨ごとに『親との関節』を作る。面の法線は二つの骨の向きの二等分（ほぼ逆向きなら子の向き）"""
    by_name = {name: (parent, head, tail) for name, parent, head, tail, _r in bones}
    joints = {}
    for name, (parent, head, tail) in by_name.items():
        if parent is None:
            continue
        parent_head, parent_tail = by_name[parent][1], by_name[parent][2]
        parent_direction = (parent_tail - parent_head).normalized()
        direction = (tail - head).normalized()
        bisector = parent_direction + direction
        normal = bisector.normalized() if bisector.length >= 0.6 else direction
        joints[name] = (parent, head, normal, JOINT_HALF_WIDTH.get(name, 0.05))
    return joints


# 服の身頃の裾（胴の殻のすぐ外）は腿に付けすぎると、歩くたびに腹の前が腿へ引き伸ばされる。
# 胴から張り出した裾（外側）ほど腿に付け、身頃そのものは一部だけにする
HEM_FOLLOW_MIN = 0.0


def pelvis_weights(point, is_garment):
    """腰の規則（Hips / Thigh_L / Thigh_R の 3 本）"""
    thigh_amount = smoothstep((LEG_FRONT_Y - point.y) / LEG_FRONT_SPAN)
    if is_garment:
        flare = smoothstep((torso_norm(point) - ARM_ELIGIBLE_NORM) / 0.3)
        thigh_amount *= HEM_FOLLOW_MIN + (1.0 - HEM_FOLLOW_MIN) * flare
    left = smoothstep((point.x + LEG_SPLIT_X) / (2 * LEG_SPLIT_X))
    return {"Hips": 1.0 - thigh_amount, "Thigh_L": thigh_amount * left, "Thigh_R": thigh_amount * (1.0 - left)}


def nearest_bone(point, bones, allowed):
    best_name, best_score = None, -1.0
    for name, _parent, head, tail, radius in bones:
        if name == "Head" or not allowed(name):
            continue
        distance = max(distance_to_segment(point, head, tail) - radius, MIN_DISTANCE)
        score = 1.0 / distance**WEIGHT_POWER
        if score > best_score:
            best_name, best_score = name, score
    return best_name


def blend_across_joints(point, primary, joints):
    """主骨の関節（親側・子側）をまたぐ幅の中にいれば、隣の骨へ連続的に切り替える"""
    weights = {primary: 1.0}
    pairs = []
    if primary in joints:
        pairs.append((joints[primary][0], primary))
    pairs += [(primary, child) for child, (parent, *_rest) in joints.items() if parent == primary]
    for parent, child in pairs:
        _parent, head, normal, half_width = joints[child]
        distance = (point - head).length
        if distance > JOINT_RADIUS:
            continue
        # 関節から遠いほど混ぜる量を 0 にする（近いほど 1）
        proximity = 1.0 - smoothstep((distance - JOINT_RADIUS * 0.6) / (JOINT_RADIUS * 0.4))
        child_share = smoothstep(((point - head).dot(normal) + half_width) / (2 * half_width))
        own_share = child_share if primary == child else 1.0 - child_share
        own_share = own_share * proximity + (1.0 - proximity)
        other = parent if primary == child else child
        mass = weights[primary]
        weights[primary] = mass * own_share
        weights[other] = weights.get(other, 0.0) + mass * (1.0 - own_share)
    return weights


def vertex_weights(point, bones, joints, mesh_name, island):
    is_top = mesh_name.startswith("Top_")
    norm = torso_norm(point)
    outside_torso = norm > TORSO_OUTSIDE_NORM
    # 服のパーツは、重心が腕の骨のすぐそば（袖・カフス）にあるものだけが腕に付く。
    # ラペルや襟は胸の中央にあり、座りでは前腕の先がその上に重なるが、腕には付けない
    island_arm_distance = min(distance_to_segment(island, h, t) for n, _p, h, t, _r in bones if n.startswith(ARM_BONE_PREFIXES))
    is_sleeve_part = mesh_name == "Body" or island_arm_distance < SLEEVE_MAX_CENTER_DISTANCE
    outside_torso = outside_torso and is_sleeve_part
    arm_eligible = norm > ARM_ELIGIBLE_NORM and is_sleeve_part
    arm_names = [n for n, *_ in bones if n.startswith(ARM_BONE_PREFIXES)]
    arm_distances = {n: distance_to_segment(point, h, t) for n, _p, h, t, _r in bones if n in arm_names}
    nearest_arm = min(arm_distances, key=arm_distances.get)
    capture = ARM_CAPTURE_BODY_DISTANCE if mesh_name == "Body" else ARM_CAPTURE_SLEEVE_DISTANCE
    is_arm_vertex = mesh_name != "Bottom" and outside_torso and arm_distances[nearest_arm] < capture
    if is_arm_vertex:
        side = nearest_arm[-2:]
        primary = nearest_bone(point, bones, lambda n: n.startswith(ARM_BONE_PREFIXES) and n.endswith(side))
        weights = blend_across_joints(point, primary, joints)
    elif is_top and point.z < SKIRT_MAX_Z and island.z < SKIRT_ISLAND_MAX_Z:
        weights = pelvis_weights(point, True)
    elif mesh_name == "Bottom" and point.z >= PELVIS_MIN_Z and min(
        distance_to_segment(point, h, t) for n, _p, h, t, _r in bones if n.startswith("Thigh")
    ) > THIGH_FLESH_RADIUS:
        weights = pelvis_weights(point, False)
    else:
        primary = nearest_bone(point, bones, lambda n: not n.startswith(ARM_BONE_PREFIXES) or arm_eligible or mesh_name == "Body")
        weights = blend_across_joints(point, primary, joints)
    top = sorted(weights.items(), key=lambda pair: pair[1], reverse=True)[:MAX_INFLUENCES]
    total = sum(weight for _name, weight in top)
    return [(name, weight / total) for name, weight in top if weight > 1e-4]


# 小さな独立パーツ（ポケット・ペン・紋・ボタン・カフス・手・肘の球・蝶ネクタイなど）は全頂点が重心のウェイトを共有し、
# 1 つの塊として動く。頂点ごとに決めると、パーツが関節をまたいだとき引き伸ばされて裂ける
RIGID_ISLAND_MAX_SIZE = 0.3  # 島のバウンディングボックスの対角線（m）


def connected_islands(mesh):
    parent = list(range(len(mesh.vertices)))

    def find(index):
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    for polygon in mesh.polygons:
        first = find(polygon.vertices[0])
        for other in polygon.vertices[1:]:
            parent[find(other)] = first
    islands = {}
    for index in range(len(mesh.vertices)):
        islands.setdefault(find(index), []).append(index)
    return list(islands.values())


def skin_mesh(obj, armature, bones, joints):
    for name, *_ in bones:
        obj.vertex_groups.new(name=name)
    world = [obj.matrix_world @ v.co for v in obj.data.vertices]
    for island in connected_islands(obj.data):
        points = [world[i] for i in island]
        low = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
        high = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
        centroid = sum(points, Vector()) / len(points)
        is_rigid = (high - low).length < RIGID_ISLAND_MAX_SIZE
        shared = vertex_weights(centroid, bones, joints, obj.name, centroid) if is_rigid else None
        for index in island:
            weights = shared or vertex_weights(world[index], bones, joints, obj.name, centroid)
            for name, weight in weights:
                obj.vertex_groups[name].add([index], weight, "REPLACE")
    modifier = obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = armature


def main():
    collection = bpy.data.collections[COLLECTION]
    remove_existing_rig(collection)
    bones = bone_table()
    armature = create_armature(collection, bones)
    skinned = [o for o in collection.objects if o.type == "MESH" and o.name.startswith(SKINNED_PATTERN)]
    joints = build_joints(bones)
    for obj in skinned:
        skin_mesh(obj, armature, bones, joints)
    print(f"rigged {len(skinned)} meshes with {len(bones)} bones; pivot {tuple(RIG_PIVOT)}")


main()
