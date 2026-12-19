import type { CameraCut, CameraMove } from '@tetsuko/shared';

// 動きの量・時間はすべて仮値。実機で見て調整する。
/** ドリーイン：この時間かけて寄り切り、以降は止める */
export const DOLLY_IN_DURATION_MS = 6000;
/** ドリーインで顔へ近づく距離（m）。寄り距離 1.6m → 1.3m */
export const DOLLY_IN_TRAVEL_M = 0.3;
/** パン：この時間で最大量まで振る。SUSTAIN_MS（0.8s）で切り替わるので、途中で切れても自然な長さにする */
export const PAN_DURATION_MS = 1500;
/** パンで話者の方向へ向く割合（0=wide のまま、1=話者を正面に捉える）。寄りカットへ切り替わる前触れ程度に抑える */
export const PAN_MAX_BLEND = 0.3;
/** 手持ち風の揺れの振幅 */
export const HANDHELD_POSITION_AMPLITUDE_M = 0.01;
export const HANDHELD_ROTATION_AMPLITUDE_RAD = (0.3 * Math.PI) / 180;

const smoothstep = (ratio: number): number => {
  const clamped = Math.min(Math.max(ratio, 0), 1);
  return clamped * clamped * (3 - 2 * clamped);
};

/** 動きは「どのカットでも意味があるもの」だけ有効にする。合わない組み合わせは none 扱い */
export function resolveMove(cut: CameraCut, move: CameraMove): CameraMove {
  if (move === 'dolly-in') return cut === 'wide' ? 'none' : move;
  if (move === 'pan-host' || move === 'pan-guest' || move === 'handheld') {
    return cut === 'wide' ? move : 'none';
  }
  return 'none';
}

/** 顔へ寄る距離（m）。0 から DOLLY_IN_TRAVEL_M まで */
export function dollyInTravelM(elapsedMs: number): number {
  return DOLLY_IN_TRAVEL_M * smoothstep(elapsedMs / DOLLY_IN_DURATION_MS);
}

/** 話者の方向へ向ける割合。0 から PAN_MAX_BLEND まで */
export function panBlend(elapsedMs: number): number {
  return PAN_MAX_BLEND * smoothstep(elapsedMs / PAN_DURATION_MS);
}

export interface HandheldOffset {
  x: number;
  y: number;
  yawRad: number;
  pitchRad: number;
}

// 軸ごとに周波数を変えて、規則的に見えないようにする（Hz）。位相は 0 なので t=0 では揺れ 0。
const HANDHELD_HZ = { x: 0.31, y: 0.43, yaw: 0.37, pitch: 0.53 };

const wave = (hz: number, totalMs: number): number => Math.sin(2 * Math.PI * hz * (totalMs / 1000));

/** 手持ち風の揺れ。totalMs はカットに依らず流れ続ける時計（切り替えで揺れが飛ばないように） */
export function handheldOffset(totalMs: number): HandheldOffset {
  return {
    x: HANDHELD_POSITION_AMPLITUDE_M * wave(HANDHELD_HZ.x, totalMs),
    y: HANDHELD_POSITION_AMPLITUDE_M * wave(HANDHELD_HZ.y, totalMs),
    yawRad: HANDHELD_ROTATION_AMPLITUDE_RAD * wave(HANDHELD_HZ.yaw, totalMs),
    pitchRad: HANDHELD_ROTATION_AMPLITUDE_RAD * wave(HANDHELD_HZ.pitch, totalMs),
  };
}
