/** 0〜1 に収めた Hermite 補間。edge0 以下で 0、edge1 以上で 1 */
export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** alpha の基準にするフレーム間隔（ms）。60Hz のとき補正後の alpha は baseAlpha と一致する */
export const REFERENCE_FRAME_MS = 1000 / 60;
/**
 * dt の上限（ms）。
 * WHY: 初回フレームやタブ非表示からの復帰で dt が巨大になると、補間が一気に目標へ飛ぶ
 */
export const MAX_FRAME_DT_MS = 100;

/**
 * 60Hz 基準の補間係数 baseAlpha を、実フレーム間隔 dtMs 向けに補正する。
 * WHY: 固定 alpha だとフレームレートで追従速度が変わる。残差が時間に対して指数減衰するよう冪で合わせる
 */
export function frameAlpha(baseAlpha: number, dtMs: number): number {
  const clampedDtMs = Math.min(MAX_FRAME_DT_MS, Math.max(0, dtMs));
  return 1 - (1 - baseAlpha) ** (clampedDtMs / REFERENCE_FRAME_MS);
}
