import { NEUTRAL_EXPRESSION, type ExpressionWeights } from '../face/expression';

/** 毎フレームの補間で目標へ近づける割合。仮の値（姿勢の POSE_SMOOTHING_ALPHA と同じ考え方） */
export const EXPRESSION_SMOOTHING_ALPHA = 0.5;

/** 顔ロスト時の目標。0 に戻せば、補間で口が元に戻る */
export const LOST_EXPRESSION: ExpressionWeights = NEUTRAL_EXPRESSION;

/** current を target へ alpha だけ近づけた 3 値を返す */
export function stepExpression(
  current: ExpressionWeights,
  target: ExpressionWeights,
  alpha: number = EXPRESSION_SMOOTHING_ALPHA,
): ExpressionWeights {
  const step = (from: number, to: number): number => from + (to - from) * alpha;
  return {
    jawOpen: step(current.jawOpen, target.jawOpen),
    mouthPucker: step(current.mouthPucker, target.mouthPucker),
    mouthSmile: step(current.mouthSmile, target.mouthSmile),
  };
}
