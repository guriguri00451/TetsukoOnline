import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

/** yaw がこの角度（度）を超えたら展開の描画をスキップする。TECH 3.3 の仮の値で、実測で決め直す */
export const YAW_SKIP_THRESHOLD_DEG = 40;
/** pitch がこの角度（度）を超えたら展開の描画をスキップする。仮の値（実測で決め直す） */
export const PITCH_SKIP_THRESHOLD_DEG = 30;

/** 回転のうち首が受け持つ割合。残りが頭。アバターは座っているので頭を多めに動かす */
export const NECK_ROTATION_WEIGHT = 0.3;

/** MediaPipe の平行移動は cm、Three.js 側は m で扱う */
const CM_TO_METERS = 0.01;
const MATRIX4_ELEMENT_COUNT = 16;
const RADIANS_TO_DEGREES = 180 / Math.PI;

export interface HeadPose {
  rotation: Quaternion;
  translation: Vector3;
}

export interface NeckHeadRotation {
  neck: Quaternion;
  head: Quaternion;
}

/**
 * MediaPipe の facialTransformationMatrixes[0].data（4x4・列優先・cm）を Three.js の姿勢へ変換する。
 * 座標系の違いはこの関数だけで吸収する（他の場所で軸を反転しない）。
 *
 * WHY 軸を反転しない:
 *  - MediaPipe の顔変換行列は右手系・Y 上・カメラ手前向きが +Z（OpenGL 流）で、
 *    Three.js と同じ向き。canonical face も +Z を向くので、軸反転すると逆に向きが壊れる。
 *  - 変えるのは単位だけ（cm → m）。
 *  - 行列にはスケールが含まれることがあるので、そのまま Quaternion にせず decompose で分離し、スケールは捨てる。
 *  - 映像の左右ミラーはここではかけない。「自分用に鏡像で見せるか」は表示側の責務
 *    （この関数でミラーすると、相手に送る姿勢まで反転してしまう）。
 */
export function matrixToHeadPose(data: ArrayLike<number>): HeadPose {
  if (data.length !== MATRIX4_ELEMENT_COUNT) {
    throw new Error(
      `facialTransformationMatrix must have ${MATRIX4_ELEMENT_COUNT} elements, got ${data.length}`,
    );
  }
  const matrix = new Matrix4().fromArray(Array.from(data)); // fromArray は列優先
  const translation = new Vector3();
  const rotation = new Quaternion();
  matrix.decompose(translation, rotation, new Vector3());
  translation.multiplyScalar(CM_TO_METERS);
  return { rotation, translation };
}

/**
 * 回転から yaw（Y 軸まわり）/ pitch（X 軸まわり）を度で取り出す。
 * 'YXZ' 順にすると、pitch を先に傾けた状態で yaw を回す人間の首の動きに近い分解になる。
 * 符号は Three.js の右手系のまま（+yaw = 顔が +X 側へ、+pitch = 下向き）。しきい値判定は絶対値なので符号は影響しない。
 */
export function getYawPitchDegrees(rotation: Quaternion): {
  yawDeg: number;
  pitchDeg: number;
} {
  const euler = new Euler().setFromQuaternion(rotation, 'YXZ');
  return {
    yawDeg: euler.y * RADIANS_TO_DEGREES,
    pitchDeg: euler.x * RADIANS_TO_DEGREES,
  };
}

/** しきい値ちょうどは描画する（超えたときだけスキップ） */
export function shouldSkipUnwrap(yawDeg: number, pitchDeg: number): boolean {
  return Math.abs(yawDeg) > YAW_SKIP_THRESHOLD_DEG || Math.abs(pitchDeg) > PITCH_SKIP_THRESHOLD_DEG;
}

/**
 * 回転を首と頭に分配する。neck = slerp(単位, 元, 0.3)、head = neck⁻¹ × 元。
 * head を引き算で求めるので、neck × head が浮動小数点誤差の範囲で元の回転に一致する
 * （両方を slerp で求めると、大きい回転で合成がずれる）。
 */
export function splitNeckHead(rotation: Quaternion): NeckHeadRotation {
  const neck = new Quaternion().slerp(rotation, NECK_ROTATION_WEIGHT);
  const head = neck.clone().invert().multiply(rotation);
  return { neck, head };
}

/** 頭の揺れ程度にだけ使うため、平行移動の長さを maxMeters 以下に収める（新しい Vector3 を返す） */
export function clampTranslation(translation: Vector3, maxMeters: number): Vector3 {
  return translation.clone().clampLength(0, maxMeters);
}

/** current を target へ alpha（0〜1）だけ近づけた新しい Quaternion を返す。受信側・自分用の補間に使う */
export function smoothQuaternion(
  current: Quaternion,
  target: Quaternion,
  alpha: number,
): Quaternion {
  return current.clone().slerp(target, alpha);
}
