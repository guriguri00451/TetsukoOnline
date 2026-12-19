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


# 腕の骨からこの距離以内にある服・肌の頂点（袖・手）は腕の骨だけで決める。
# 手は膝の上（腿の真上）にあるので、距離だけで決めると腿の骨に取られ、腕を下ろしても手が膝に残ってしまう
ARM_CAPTURE_DISTANCE = 0.09
# Body は首・腕・手しか無く、腿に取られる部位が無いので広く取る（手の先の尖った端が腿の骨に引かれるのを防ぐ）
BODY_ARM_CAPTURE_DISTANCE = 0.25
ARM_BONE_PREFIXES = ("UpperArm", "Forearm")
TORSO_BONES = ("Spine", "Neck")


def vertex_weights(point, bones, capture_distance=ARM_CAPTURE_DISTANCE):
    nearest_arm_name, arm_distance = None, math.inf
    for name, _parent, head, tail, _radius in bones:
        if name.startswith(ARM_BONE_PREFIXES):
            distance = distance_to_segment(point, head, tail)
            if distance < arm_distance:
                nearest_arm_name, arm_distance = name, distance
    is_arm_vertex = arm_distance < capture_distance
    # 手の内側の端は反対の腕に近いので、左右は一番近い腕の側に固定する（さもないと手が体の中央へ引き伸ばされる）
    arm_side = nearest_arm_name[-2:] if is_arm_vertex else None
    scored = []
    for name, _parent, head, tail, radius in bones:
        if name == "Head":
            continue  # 頭は剛体パーツの親になるだけでスキンはしない
        if is_arm_vertex and not (name.startswith(TORSO_BONES) or (name.startswith(ARM_BONE_PREFIXES) and name.endswith(arm_side))):
            continue
        distance = max(distance_to_segment(point, head, tail) - radius, MIN_DISTANCE)
        scored.append((name, 1.0 / distance**WEIGHT_POWER))
    scored.sort(key=lambda pair: pair[1], reverse=True)
    top = scored[:MAX_INFLUENCES]
    total = sum(score for _name, score in top)
    return [(name, score / total) for name, score in top]


def capture_distance_for(mesh_name):
    if mesh_name == "Bottom":
        return 0.0  # ズボンは腕に引かれない
    return BODY_ARM_CAPTURE_DISTANCE if mesh_name == "Body" else ARM_CAPTURE_DISTANCE


def skin_mesh(obj, armature, bones):
    for name, *_ in bones:
        obj.vertex_groups.new(name=name)
    for vertex in obj.data.vertices:
        for name, weight in vertex_weights(obj.matrix_world @ vertex.co, bones, capture_distance=capture_distance_for(obj.name)):
            obj.vertex_groups[name].add([vertex.index], weight, "REPLACE")
    modifier = obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = armature


def main():
    collection = bpy.data.collections[COLLECTION]
    remove_existing_rig(collection)
    bones = bone_table()
    armature = create_armature(collection, bones)
    skinned = [o for o in collection.objects if o.type == "MESH" and o.name.startswith(SKINNED_PATTERN)]
    for obj in skinned:
        skin_mesh(obj, armature, bones)
    print(f"rigged {len(skinned)} meshes with {len(bones)} bones; pivot {tuple(RIG_PIVOT)}")


main()
