/**
 * 内唇の輪の頂点番号（MediaPipe canonical 番号）。
 * 口角（78・308）は上下の輪の両方に属する。
 */
export const INNER_UPPER_LIP_RING = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308] as const;
export const INNER_LOWER_LIP_RING = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308] as const;

const INNER_LIP_VERTICES: ReadonlySet<number> = new Set([
  ...INNER_UPPER_LIP_RING,
  ...INNER_LOWER_LIP_RING,
]);

/** 黒が見え始める jawOpen。これ未満は 0（口の閉じ際の微小な値で黒がちらつかないように） */
export const MOUTH_DARK_START_JAW_OPEN = 0.05;
/** 黒が完全に濃くなる jawOpen */
export const MOUTH_DARK_FULL_JAW_OPEN = 0.35;

/**
 * 3 頂点がすべて内唇の輪に入る三角形 = 口の中。
 * @returns 三角形ごとの頂点番号 [a, b, c]
 */
export function extractMouthInteriorTriangles(
  indices: readonly number[],
): [number, number, number][] {
  const triangles: [number, number, number][] = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i]!;
    const b = indices[i + 1]!;
    const c = indices[i + 2]!;
    if (INNER_LIP_VERTICES.has(a) && INNER_LIP_VERTICES.has(b) && INNER_LIP_VERTICES.has(c)) {
      triangles.push([a, b, c]);
    }
  }
  return triangles;
}

/** jawOpen（0〜1）から口の中の黒の不透明度（0〜1）を決める。smoothstep で立ち上がりをなめらかにする */
export function computeMouthDarkness(jawOpen: number): number {
  const t = Math.min(
    1,
    Math.max(
      0,
      (jawOpen - MOUTH_DARK_START_JAW_OPEN) /
        (MOUTH_DARK_FULL_JAW_OPEN - MOUTH_DARK_START_JAW_OPEN),
    ),
  );
  return t * t * (3 - 2 * t);
}
