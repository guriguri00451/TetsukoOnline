import { Quaternion, Vector3 } from 'three';
import {
  clampTranslation,
  getYawPitchDegrees,
  matrixToHeadPose,
  smoothQuaternion,
  splitNeckHead,
} from '../face/pose';
import { REFERENCE_FRAME_MS, frameAlpha } from '../face/math';

/** 頭の揺れ程度にだけ使う平行移動の上限（m）。仮の値（実測で決め直す） */
export const MAX_TRANSLATION_METERS = 0.03;
/** 毎フレームの補間で目標へ近づける割合。仮の値（大きいほど追従が速く、カクつきやすい） */
export const POSE_SMOOTHING_ALPHA = 0.35;

export type FaceStatus = 'TRACKING' | 'LOST' | 'SKIPPED';

export interface HeadTarget {
  neck: Quaternion;
  head: Quaternion;
  translation: Vector3;
}

export function createRestTarget(): HeadTarget {
  return { neck: new Quaternion(), head: new Quaternion(), translation: new Vector3() };
}

/** 顔ロスト時の目標。単位回転に戻せば、補間で正面へ戻る */
export function createLostTarget(): HeadTarget {
  return createRestTarget();
}

/**
 * 基準位置（顔を見つけた最初のフレームの translation）。null は未取得で、次の顔検出で取り直す。
 * WHY: 行列の translation はカメラ座標系での顔の絶対位置（カメラの前 40〜60cm）で、頭の揺れではない。
 * 絶対位置をそのままクランプすると常に奥行き方向へ押し込まれるので、基準からの相対移動にだけ上限をかける。
 */
export type TranslationBaseline = Vector3 | null;

/**
 * 顔変換行列から首・頭の目標回転と yaw/pitch を決める。鏡像はここではかけない（TECH 3.2）。
 * baseline が null なら今回の translation を基準にする（相対移動は 0）。新しい baseline を返すので、
 * 呼び出し側は持ち回る。顔ロスト時は呼び出し側が null に戻す。
 */
export function computeHeadTarget(
  matrix: ArrayLike<number>,
  baseline: TranslationBaseline,
): {
  target: HeadTarget;
  yawDeg: number;
  pitchDeg: number;
  baseline: Vector3;
} {
  const pose = matrixToHeadPose(matrix);
  const { yawDeg, pitchDeg } = getYawPitchDegrees(pose.rotation);
  const { neck, head } = splitNeckHead(pose.rotation);
  const nextBaseline = baseline ?? pose.translation.clone();
  const relative = pose.translation.clone().sub(nextBaseline);
  const translation = clampTranslation(relative, MAX_TRANSLATION_METERS);
  return { target: { neck, head, translation }, yawDeg, pitchDeg, baseline: nextBaseline };
}

/** current を target へ近づけた新しい値を返す。dtMs 省略時は 60Hz 相当（従来の固定 alpha） */
export function stepTowardTarget(
  current: HeadTarget,
  target: HeadTarget,
  dtMs: number = REFERENCE_FRAME_MS,
): HeadTarget {
  const alpha = frameAlpha(POSE_SMOOTHING_ALPHA, dtMs);
  return {
    neck: smoothQuaternion(current.neck, target.neck, alpha),
    head: smoothQuaternion(current.head, target.head, alpha),
    translation: current.translation.clone().lerp(target.translation, alpha),
  };
}

/** 展開を描いたかどうかではなく、顔が見えているかと描画結果から状態を決める */
export function determineFaceStatus(isFaceVisible: boolean, isUnwrapDrawn: boolean): FaceStatus {
  if (!isFaceVisible) return 'LOST';
  return isUnwrapDrawn ? 'TRACKING' : 'SKIPPED';
}
