export type Vec3 = readonly [number, number, number];

export type CameraEasing = 'linear' | 'easeInOut';

/** easing は「このキーフレームから次のキーフレームまで」の区間に掛かる（最後のキーフレームでは使われない） */
export interface CameraKeyframe {
  timeMs: number;
  position: Vec3;
  target: Vec3;
  easing: CameraEasing;
}

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

const EASING_FUNCTIONS: Record<CameraEasing, (progress: number) => number> = {
  linear: (progress) => progress,
  // smoothstep。パンの始まりと終わりで速度が 0 になり、カットのような唐突さが出ない
  easeInOut: (progress) => progress * progress * (3 - 2 * progress),
};

/** 空・時刻が昇順でない（同時刻も不可）キーフレーム列はエラー。同時刻を許すと区間長 0 の割り算になる */
export function validateCameraPath(keyframes: readonly CameraKeyframe[]): void {
  if (keyframes.length === 0) throw new Error('カメラパスのキーフレームが空です');
  keyframes.forEach((keyframe, index) => {
    const previous = keyframes[index - 1];
    if (previous !== undefined && !(keyframe.timeMs > previous.timeMs)) {
      throw new Error(
        `カメラパスのキーフレームは時刻の昇順（同時刻不可）にしてください: [${index - 1}]=${previous.timeMs}ms, [${index}]=${keyframe.timeMs}ms`,
      );
    }
  });
}

function lerpVec3(from: Vec3, to: Vec3, ratio: number): [number, number, number] {
  return [
    from[0] + (to[0] - from[0]) * ratio,
    from[1] + (to[1] - from[1]) * ratio,
    from[2] + (to[2] - from[2]) * ratio,
  ];
}

/** timeMs の位置・注視点を返す純粋関数。範囲外は先頭・末尾のキーフレームにクランプする */
export function sampleCameraPath(keyframes: readonly CameraKeyframe[], timeMs: number): CameraPose {
  validateCameraPath(keyframes);
  // validate で空でないことは保証済み
  const first = keyframes[0]!;
  const last = keyframes[keyframes.length - 1]!;
  if (timeMs <= first.timeMs) return { position: [...first.position], target: [...first.target] };
  if (timeMs >= last.timeMs) return { position: [...last.position], target: [...last.target] };

  const nextIndex = keyframes.findIndex((keyframe) => keyframe.timeMs > timeMs);
  // 先頭・末尾は上でクランプ済みなので、必ず前後のキーフレームがある
  const from = keyframes[nextIndex - 1]!;
  const to = keyframes[nextIndex]!;
  const progress = (timeMs - from.timeMs) / (to.timeMs - from.timeMs);
  const ratio = EASING_FUNCTIONS[from.easing](progress);
  return {
    position: lerpVec3(from.position, to.position, ratio),
    target: lerpVec3(from.target, to.target, ratio),
  };
}
