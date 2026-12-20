"""guest_parts.blend のリグに Walk / SitDown / Seated の 3 クリップ（Action）を作る。何回実行しても同じ結果になる。

使い方（リポジトリのルートで。実行後に .blend を保存する）:
  /Applications/Blender.app/Contents/MacOS/Blender -b web/assets/GuestV1/guest_parts.blend \
    --python web/assets/GuestV1/animate_guest_parts.py \
    --python-expr "import bpy; bpy.ops.wm.save_mainfile()"

契約（docs/wiki/tech/guest-parts-contract.md）：回転と Hips の位置だけ。スケールのトラックは入れない。
ボーンのローカル軸は glTF と同じ（+X 横・+Y 上・+Z 正面）。回転の符号は「+X まわり＝前→下」。
レストは座り姿勢なので、立ち姿勢は各ボーンの回転と Hips の位置で作る。脚は座りと立ちが 90° 違うので、
座る動きは足を床に置いたままにする 2 リンク IK を回転に焼いて作る（足を滑らせないため）。
"""
import math

import bpy
from mathutils import Euler, Vector

FPS = 30
COLLECTION = "GuestV1"

WALK_PERIOD_SEC = 2.0  # 入場の歩行 12 秒がちょうど 6 周期。SitDown 開始時に Walk の位相 0 になる
SIT_DOWN_SEC = 3.0
SEATED_LOOP_SEC = 4.0

# 平面（f=正面方向, h=上）での脚の寸法。レスト（座り）のボーン位置から取った
HIP_REST = Vector((0.05, 0.50))
THIGH_VECTOR = Vector((0.47, 0.0))  # 股関節→膝（座りでは水平に前）
SHIN_VECTOR = Vector((0.06, -0.41))  # 膝→足首（ほぼ真下）
ANKLE_REST = HIP_REST + THIGH_VECTOR + SHIN_VECTOR
ANKLE_HEIGHT_ABOVE_SOLE = 0.09
LEG_REACH_MAX = THIGH_VECTOR.length + SHIN_VECTOR.length

# 立ったとき、足を座りの足の位置に置く（座る動きの間ずっと足を動かさない）ための Hips の前方オフセット
STAND_FORWARD = 0.47
# 完全に伸ばすと IK が特異になるので、立ち姿勢でも膝をわずかに曲げる
STAND_LEG_REACH = 0.875

WALK_SWING_DEG = 25.0  # 腿の前後振り。0.42m/s・周期 2s の歩幅に合う値（足の滑りが最小）
WALK_KNEE_BASE_DEG = 5.0
WALK_KNEE_SWING_DEG = 35.0
ARM_SWING_DEG = 26.0  # 歩行中の腕の前後振り（上腕）
# 上腕・前腕のレストは「前に 25°・水平より 12° 下」。この角度だけ回すと、それぞれ真下を向く
UPPER_ARM_HANG_PITCH_DEG = 25.0
FOREARM_HANG_PITCH_DEG = 78.0
ELBOW_FLEX_DEG = 18.0  # 立っているときの肘の曲がり（前腕が上腕から前へ出る角度）
ELBOW_FLEX_SWING_DEG = 4.0  # 腕を前に振るとき、肘をさらに曲げる量
ARM_ABDUCTION_DEG = 6.0  # 手を体から少し離す（上腕を外へ開く）
FOREARM_YAW_DEG = 33.0  # レストの前腕は体の内側へ向く。立つときは外へ向けて体にめり込ませない

ANIMATED_BONES = (
    "Hips", "Spine", "Neck",
    "Thigh_L", "Shin_L", "Foot_L", "Thigh_R", "Shin_R", "Foot_R",
    "UpperArm_L", "Forearm_L", "UpperArm_R", "Forearm_R",
)  # fmt: skip
# 全クリップで全部のボーンにキーを打つ。キーが無いボーンは別クリップの最後の姿勢が残ってしまうため


def rotate_fh(vector, angle):
    """平面 (f, h) のベクトルを +X まわり（前→下）に angle 回す"""
    return Vector((
        vector.x * math.cos(angle) + vector.y * math.sin(angle),
        -vector.x * math.sin(angle) + vector.y * math.cos(angle),
    ))  # fmt: skip


def angle_of(vector):
    return math.atan2(vector.y, vector.x)


def smoothstep(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


# ---------- ポーズ（ボーンごとのオイラー角 [rad]・順序つき、Hips の位置） ----------
class Pose:
    def __init__(self):
        self.rotations = {name: (0.0, 0.0, 0.0) for name in ANIMATED_BONES}
        self.hips_location = Vector((0, 0, 0))

    def blended(self, other, t):
        result = Pose()
        for name in ANIMATED_BONES:
            result.rotations[name] = tuple(lerp(a, b, t) for a, b in zip(self.rotations[name], other.rotations[name]))
        result.hips_location = self.hips_location.lerp(other.hips_location, t)
        return result


def euler_order(name):
    return "YXZ" if name.startswith("Forearm") else "XYZ"


def set_arms(pose, swing=(0.0, 0.0), yaw_amount=1.0):
    """swing=(L, R) は上腕の前後振り [rad]（前が正）。立ち姿勢は swing=0。
    yaw_amount は前腕を外へ向ける割合（座りへ戻すときに 0 へ）"""
    for side, sign, swing_rad in (("L", 1, swing[0]), ("R", -1, swing[1])):
        upper_pitch = math.radians(UPPER_ARM_HANG_PITCH_DEG) - swing_rad
        flex = math.radians(ELBOW_FLEX_DEG) + math.radians(ELBOW_FLEX_SWING_DEG) * swing_rad / math.radians(ARM_SWING_DEG)
        forearm_pitch = math.radians(FOREARM_HANG_PITCH_DEG) - swing_rad - flex
        pose.rotations[f"UpperArm_{side}"] = (upper_pitch, 0.0, sign * math.radians(ARM_ABDUCTION_DEG))
        pose.rotations[f"Forearm_{side}"] = (
            forearm_pitch - upper_pitch, sign * math.radians(FOREARM_YAW_DEG) * yaw_amount, 0.0,
        )  # fmt: skip


def set_leg(pose, side, thigh_total, shin_total, foot_total=0.0):
    pose.rotations[f"Thigh_{side}"] = (thigh_total, 0.0, 0.0)
    pose.rotations[f"Shin_{side}"] = (shin_total - thigh_total, 0.0, 0.0)
    pose.rotations[f"Foot_{side}"] = (foot_total - shin_total, 0.0, 0.0)


def ankle_height(hips_up, thigh_total, shin_total):
    return HIP_REST.y + hips_up + rotate_fh(THIGH_VECTOR, thigh_total).y + rotate_fh(SHIN_VECTOR, shin_total).y


def walk_pose(phase):
    """phase 0..1。位相 0 は左足が前に出た両脚支持。足が床に付くよう Hips の高さを毎フレーム決める"""
    pose = Pose()
    swing = math.radians(WALK_SWING_DEG)
    legs = {}
    for side, offset in (("L", 0.0), ("R", 0.5)):
        p = phase + offset
        alpha = swing * math.cos(2 * math.pi * p)  # 前に振る角度
        knee = math.radians(WALK_KNEE_BASE_DEG + WALK_KNEE_SWING_DEG * max(0.0, -math.sin(2 * math.pi * p)))
        legs[side] = (math.pi / 2 - alpha, -alpha + knee)
        set_leg(pose, side, *legs[side])
    lowest = min(ankle_height(0.0, *angles) for angles in legs.values())
    hips_up = ANKLE_HEIGHT_ABOVE_SOLE - lowest
    pose.hips_location = Vector((0.0, hips_up, STAND_FORWARD))
    arm_swing = math.radians(ARM_SWING_DEG) * math.cos(2 * math.pi * phase)
    set_arms(pose, swing=(-arm_swing, arm_swing))  # 左足が前のとき左腕は後ろ
    pose.rotations["Spine"] = (0.0, math.radians(2.0) * math.cos(2 * math.pi * phase), 0.0)  # 肩の軽いひねり
    return pose


def solve_leg(hip, ankle_target, previous_delta):
    """2 リンク IK（平面）。戻り値は (腿の全体の回転, 脛の全体の回転, 膝の角度 delta)。足は届く範囲に丸める"""
    to_ankle = ankle_target - hip
    distance = min(to_ankle.length, LEG_REACH_MAX - 1e-4)

    def reach(delta):
        return (THIGH_VECTOR + rotate_fh(SHIN_VECTOR, delta)).length

    # delta の候補を粗く刻んで distance と一致する点を探し、前フレームに近い解を選ぶ（膝が裏返らないように）
    roots = []
    steps = 3600
    for i in range(steps):
        a = -math.pi + 2 * math.pi * i / steps
        b = -math.pi + 2 * math.pi * (i + 1) / steps
        fa, fb = reach(a) - distance, reach(b) - distance
        if fa == 0 or fa * fb < 0:
            for _ in range(40):
                mid = (a + b) / 2
                if (reach(a) - distance) * (reach(mid) - distance) <= 0:
                    b = mid
                else:
                    a = mid
            roots.append((a + b) / 2)
    delta = min(roots, key=lambda r: abs(r - previous_delta))
    chain = THIGH_VECTOR + rotate_fh(SHIN_VECTOR, delta)
    thigh_total = angle_of(chain) - angle_of(to_ankle)
    return thigh_total, thigh_total + delta, delta


def ik_pose(forward, up, lean, arms_t, previous_deltas, standing_arms_blend):
    """足を座りの足の位置に置いたまま、Hips を (forward, up)・背骨を lean だけ動かした姿勢"""
    pose = Pose()
    hip = HIP_REST + Vector((forward, up))
    deltas = {}
    for side in ("L", "R"):
        thigh_total, shin_total, delta = solve_leg(hip, ANKLE_REST, previous_deltas[side])
        set_leg(pose, side, thigh_total, shin_total)
        deltas[side] = delta
    pose.hips_location = Vector((0.0, up, forward))
    pose.rotations["Spine"] = (lean, 0.0, 0.0)
    pose.rotations["Neck"] = (-0.6 * lean, 0.0, 0.0)  # 頭が下を向きすぎないよう首で戻す
    arms = Pose()
    set_arms(arms)
    rest_arms = Pose()
    for name in ANIMATED_BONES:
        if name.startswith(("UpperArm", "Forearm")):
            pose.rotations[name] = arms.blended(rest_arms, arms_t).rotations[name]
    return pose, deltas


def stand_up_for_sit():
    """立ち姿勢の Hips の高さ。STAND_LEG_REACH だけ脚が伸びる高さ"""
    horizontal = ANKLE_REST.x - (HIP_REST.x + STAND_FORWARD)
    return ANKLE_REST.y + math.sqrt(STAND_LEG_REACH**2 - horizontal**2) - HIP_REST.y


# SitDown の Hips 経路（秒, 前へのオフセット, 上へのオフセット, 前傾 deg）。最後は座りのレスト
SIT_START_BLEND_END_SEC = 0.7
SIT_KEYS = (
    (0.7, STAND_FORWARD, None, 0.0),
    (1.1, STAND_FORWARD, None, 22.0),  # 前傾して体重を前に
    (1.5, 0.40, 0.30, 30.0),
    (2.1, 0.20, 0.12, 24.0),
    (2.6, 0.05, 0.03, 8.0),
    (SIT_DOWN_SEC, 0.0, 0.0, 0.0),
)
ARMS_TO_LAP_START_SEC = 1.5
ARMS_TO_LAP_END_SEC = 2.8


def sit_key_at(t):
    stand_up = stand_up_for_sit()
    keys = [(k[0], k[1], stand_up if k[2] is None else k[2], k[3]) for k in SIT_KEYS]
    for (t0, f0, u0, l0), (t1, f1, u1, l1) in zip(keys, keys[1:]):
        if t0 <= t <= t1:
            e = smoothstep((t - t0) / (t1 - t0))
            return lerp(f0, f1, e), lerp(u0, u1, e), math.radians(lerp(l0, l1, e))
    return keys[-1][1], keys[-1][2], math.radians(keys[-1][3])


def sit_down_poses():
    """フレームごとのポーズ。ゴール（レスト）から時間を戻して IK を解くので、膝の向きが連続する"""
    total = int(round(SIT_DOWN_SEC * FPS))
    poses = {}
    deltas = {"L": 0.0, "R": 0.0}
    for frame in range(total, -1, -1):
        t = frame / FPS
        if t >= SIT_START_BLEND_END_SEC:
            forward, up, lean = sit_key_at(t)
            arms_t = smoothstep((t - ARMS_TO_LAP_START_SEC) / (ARMS_TO_LAP_END_SEC - ARMS_TO_LAP_START_SEC))
            pose, deltas = ik_pose(forward, up, lean, arms_t, deltas, 1.0)
            poses[frame] = pose
    stand = poses[int(round(SIT_START_BLEND_END_SEC * FPS))]
    walk_end = walk_pose(0.0)
    for frame in range(0, int(round(SIT_START_BLEND_END_SEC * FPS))):
        # 歩きの最後の姿勢から立ち姿勢へ、足を揃える（Walk の終端と SitDown の始端を一致させる）
        poses[frame] = walk_end.blended(stand, smoothstep(frame / (SIT_START_BLEND_END_SEC * FPS)))
    # 終端はレストそのもの
    poses[total] = Pose()
    return [poses[f] for f in range(total + 1)]


def seated_poses():
    total = int(round(SEATED_LOOP_SEC * FPS))
    poses = []
    for frame in range(total + 1):
        pose = Pose()
        breath = math.sin(2 * math.pi * frame / total)
        pose.rotations["Spine"] = (math.radians(0.9) * breath, 0.0, 0.0)
        pose.rotations["UpperArm_L"] = (math.radians(0.5) * breath, 0.0, 0.0)
        pose.rotations["UpperArm_R"] = (math.radians(0.5) * breath, 0.0, 0.0)
        poses.append(pose)
    return poses


def walk_poses():
    total = int(round(WALK_PERIOD_SEC * FPS))
    return [walk_pose(frame / total) for frame in range(total + 1)]


# ---------- Action への書き込み ----------
def apply_pose(armature, pose):
    for name in ANIMATED_BONES:
        bone = armature.pose.bones[name]
        bone.rotation_mode = "QUATERNION"
        bone.rotation_quaternion = Euler(pose.rotations[name], euler_order(name)).to_quaternion()
    armature.pose.bones["Hips"].location = pose.hips_location


def bake_action(armature, name, poses):
    if name in bpy.data.actions:
        bpy.data.actions.remove(bpy.data.actions[name])
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    armature.animation_data_create()
    armature.animation_data.action = action
    for frame, pose in enumerate(poses):
        apply_pose(armature, pose)
        for bone_name in ANIMATED_BONES:
            bone = armature.pose.bones[bone_name]
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone_name)
        armature.pose.bones["Hips"].keyframe_insert("location", frame=frame, group="Hips")
    action.use_frame_range = True
    action.frame_start, action.frame_end = 0, len(poses) - 1
    return action


def main():
    armature = next(o for o in bpy.data.collections[COLLECTION].objects if o.type == "ARMATURE")
    bpy.context.scene.render.fps = FPS
    bake_action(armature, "Walk", walk_poses())
    bake_action(armature, "SitDown", sit_down_poses())
    bake_action(armature, "Seated", seated_poses())
    action = bpy.data.actions["Seated"]
    armature.animation_data.action = None  # どのクリップもアクティブにしない（書き出しは全 Action を出す）
    for bone in armature.pose.bones:
        bone.rotation_quaternion = (1, 0, 0, 0)
        bone.location = (0, 0, 0)
    print("baked", [(a.name, a.frame_end) for a in bpy.data.actions], action.name)


main()
