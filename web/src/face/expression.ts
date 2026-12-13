import type { CanonicalFace } from './canonicalFace';

type Positions = CanonicalFace['positions'];

/** メッシュ変形で表す口まわりの表情。各 0〜1（SPEC 5 章） */
export interface ExpressionWeights {
  jawOpen: number;
  mouthPucker: number;
  mouthSmile: number;
}

export const NEUTRAL_EXPRESSION: ExpressionWeights = { jawOpen: 0, mouthPucker: 0, mouthSmile: 0 };

export interface ExpressionCategory {
  categoryName: string;
  score: number;
}

const JAW_OPEN_NAME = 'jawOpen';
const MOUTH_PUCKER_NAME = 'mouthPucker';
const MOUTH_SMILE_LEFT_NAME = 'mouthSmileLeft';
const MOUTH_SMILE_RIGHT_NAME = 'mouthSmileRight';

/**
 * blendshape の categories から 3 つの表情値を取り出す。mouthSmile は左右の平均。
 * 見つからない名前があれば、握りつぶさずエラー（0 で代用すると、設定ミスに気づけない）
 */
export function extractExpression(
  categories: readonly ExpressionCategory[] | undefined,
): ExpressionWeights {
  const scoreOf = (name: string): number | undefined =>
    categories?.find((category) => category.categoryName === name)?.score;
  const jawOpen = scoreOf(JAW_OPEN_NAME);
  const mouthPucker = scoreOf(MOUTH_PUCKER_NAME);
  const smileLeft = scoreOf(MOUTH_SMILE_LEFT_NAME);
  const smileRight = scoreOf(MOUTH_SMILE_RIGHT_NAME);

  const missing = [
    [JAW_OPEN_NAME, jawOpen],
    [MOUTH_PUCKER_NAME, mouthPucker],
    [MOUTH_SMILE_LEFT_NAME, smileLeft],
    [MOUTH_SMILE_RIGHT_NAME, smileRight],
  ].filter(([, score]) => score === undefined);
  if (
    missing.length > 0 ||
    jawOpen === undefined ||
    mouthPucker === undefined ||
    smileLeft === undefined ||
    smileRight === undefined
  ) {
    const names =
      categories?.map((category) => category.categoryName).join(',') ?? '(categories なし)';
    throw new Error(
      `blendshape に ${missing.map(([name]) => name).join(',')} が見つかりません。outputFaceBlendshapes が true か、モデルが blendshape 対応か確認してください（得られたカテゴリ: ${names}）`,
    );
  }
  return { jawOpen, mouthPucker, mouthSmile: (smileLeft + smileRight) / 2 };
}

/** canonical face の頂点番号（MediaPipe 共通） */
const INNER_UPPER_LIP_INDEX = 13;
const INNER_LOWER_LIP_INDEX = 14;
const LEFT_MOUTH_CORNER_INDEX = 61;
const RIGHT_MOUTH_CORNER_INDEX = 291;

/**
 * すぼめの影響半径（cm）。口の中心からこの距離で重み 0。仮の値。
 * WHY: 口角（中心から約 2.7cm）まで効かせ、鼻先（約 3.8cm）や頬には効かせない
 */
export const PUCKER_RADIUS_CM = 3.5;
/**
 * 笑顔の影響半径（cm）。口角からこの距離で重み 0。仮の値。
 * WHY: 口の中心の頂点（口角から約 2.65cm）に効かないようにして、口の中央は動かさない
 */
export const SMILE_RADIUS_CM = 2.5;

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 距離 0 で 1、radius で 0 になる重み */
function proximityWeight(distance: number, radiusCm: number): number {
  return 1 - smoothstep(0, radiusCm, distance);
}

/** 各頂点の「すぼめの重み」（0〜1）。口の中心（内唇の上下の中点）に近いほど 1 */
export function computePuckerWeights(positions: Positions): number[] {
  const upper = positions[INNER_UPPER_LIP_INDEX]!;
  const lower = positions[INNER_LOWER_LIP_INDEX]!;
  const center = [0, 1, 2].map((axis) => (upper[axis]! + lower[axis]!) / 2);
  return positions.map((position) =>
    proximityWeight(
      Math.hypot(...position.map((value, axis) => value - center[axis]!)),
      PUCKER_RADIUS_CM,
    ),
  );
}

/**
 * 各頂点の「笑顔の重み」（0〜1）。同じ側（x の符号）の口角に近いほど 1。
 * x = 0 の頂点は左右どちらにも属さないので 0（外向きの方向が決まらない）
 */
export function computeSmileWeights(positions: Positions): number[] {
  const leftCorner = positions[LEFT_MOUTH_CORNER_INDEX]!;
  const rightCorner = positions[RIGHT_MOUTH_CORNER_INDEX]!;
  return positions.map((position) => {
    const x = position[0];
    if (x === 0) return 0;
    // WHY: 頂点 61 / 291 のどちらが x<0 側かは座標から決める（モデル差し替えに追従）
    const sameSideCorner = x < 0 === leftCorner[0] < 0 ? leftCorner : rightCorner;
    const distance = Math.hypot(...position.map((value, axis) => value - sameSideCorner[axis]!));
    return proximityWeight(distance, SMILE_RADIUS_CM);
  });
}
