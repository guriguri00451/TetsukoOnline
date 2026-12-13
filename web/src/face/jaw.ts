import type { CanonicalFace } from './canonicalFace';

/** canonical face の頂点番号（MediaPipe 共通）。口の位置はここから読む */
const INNER_UPPER_LIP_INDEX = 13;
const INNER_LOWER_LIP_INDEX = 14;
const LEFT_MOUTH_CORNER_INDEX = 61;
const RIGHT_MOUTH_CORNER_INDEX = 291;

/**
 * |x| がこの値（cm）より大きい頂点は、あごの付け根に近い側面として重みを弱め始める。
 * 値は口角の |x| ではなく、その外側から始めるための余白込み（口角自体は口の開きに追従させたい）。
 */
const LATERAL_FADE_MARGIN_CM = 0.5;
/** |x| がこの値（cm）以上で重み 0。頬骨〜あご骨の付け根はあごと一緒に動かさない */
const LATERAL_ZERO_X_CM = 7.0;

type Positions = CanonicalFace['positions'];

export interface JawCategory {
  categoryName: string;
  score: number;
}

/** blendshape の categories から jawOpen（0〜1）だけを取り出す。見つからないときは握りつぶさずエラー */
export function extractJawOpen(categories: readonly JawCategory[] | undefined): number {
  const jaw = categories?.find((category) => category.categoryName === 'jawOpen');
  if (jaw === undefined) {
    const names =
      categories?.map((category) => category.categoryName).join(',') ?? '(categories なし)';
    throw new Error(
      `blendshape に jawOpen が見つかりません。outputFaceBlendshapes が true か、モデルが blendshape 対応か確認してください（得られたカテゴリ: ${names}）`,
    );
  }
  return jaw.score;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 各頂点の「あごの重み」（0〜1）。口を開けたときにどれだけ下げるかの係数。
 * - 縦：内唇の上（頂点 13）の y 以上は 0、内唇の下（頂点 14）の y 以下は 1。間は smoothstep。
 *   上下の内唇の隙間がそのまま開口量になるよう、頂点 14 が 1 になる範囲にしている。
 * - 横：口角の |x| + 余白までは 1、LATERAL_ZERO_X_CM に向けて 0 へ（あごの付け根は動かさない）
 * 位置は canonical 座標（y 上向き）から読むので、モデルを差し替えても追従する。
 */
export function computeJawWeights(positions: Positions): number[] {
  const upperLipY = positions[INNER_UPPER_LIP_INDEX]![1];
  const lowerLipY = positions[INNER_LOWER_LIP_INDEX]![1];
  const cornerX = Math.max(
    Math.abs(positions[LEFT_MOUTH_CORNER_INDEX]![0]),
    Math.abs(positions[RIGHT_MOUTH_CORNER_INDEX]![0]),
  );
  const lateralFadeStartX = cornerX + LATERAL_FADE_MARGIN_CM;

  return positions.map(([x, y]) => {
    const vertical = smoothstep(upperLipY, lowerLipY, y);
    const lateral = 1 - smoothstep(lateralFadeStartX, LATERAL_ZERO_X_CM, Math.abs(x));
    return vertical * lateral;
  });
}
