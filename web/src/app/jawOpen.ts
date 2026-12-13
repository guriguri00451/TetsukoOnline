/** 毎フレームの補間で目標へ近づける割合。仮の値（姿勢の POSE_SMOOTHING_ALPHA と同じ考え方） */
export const JAW_SMOOTHING_ALPHA = 0.5;

/** 顔ロスト時の目標。0 に戻せば、補間で口が閉じる */
export const LOST_JAW_OPEN = 0;

/** current を target へ alpha だけ近づけた値を返す */
export function stepJawOpen(
  current: number,
  target: number,
  alpha: number = JAW_SMOOTHING_ALPHA,
): number {
  return current + (target - current) * alpha;
}
