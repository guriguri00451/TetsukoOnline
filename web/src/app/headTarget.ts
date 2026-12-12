import { Quaternion, Vector3 } from 'three';
import {
  clampTranslation,
  getYawPitchDegrees,
  matrixToHeadPose,
  smoothQuaternion,
  splitNeckHead,
} from '../face/pose';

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

/** 顔変換行列から首・頭の目標回転と yaw/pitch を決める。鏡像はここではかけない（TECH 3.2） */
export function computeHeadTarget(matrix: ArrayLike<number>): {
  target: HeadTarget;
  yawDeg: number;
  pitchDeg: number;
} {
  const pose = matrixToHeadPose(matrix);
  const { yawDeg, pitchDeg } = getYawPitchDegrees(pose.rotation);
  const { neck, head } = splitNeckHead(pose.rotation);
  const translation = clampTranslation(pose.translation, MAX_TRANSLATION_METERS);
  return { target: { neck, head, translation }, yawDeg, pitchDeg };
}

/** current を target へ alpha だけ近づけた新しい値を返す */
export function stepTowardTarget(
  current: HeadTarget,
  target: HeadTarget,
  alpha: number = POSE_SMOOTHING_ALPHA,
): HeadTarget {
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
