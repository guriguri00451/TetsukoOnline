/**
 * 2 人（ソファとアームチェアの間は約 2.6m、中央は x≈0.33）が 16:9・fov 30° に収まる引きのカット。CamWide ノードの位置・向きの元。
 * 席の位置（SEAT_LAYOUT）を変えたら引き具合も見直す
 */
export const WIDE_SHOT = { position: [0.33, 1.4, 4.0], target: [0.33, 0.95, -0.6] } as const;

/**
 * 縦画面の引き。2 人（横に 2.6m）を縦長に収めるため、右手前から斜めに撮って 2 人の横の間隔を詰める。
 * 司会の背後から撮る肩越しも試したが、セットの外（ドア・床の切れ目）が映るのでやめた。
 * 値は debug-cameras.html で見ながら決めた
 */
export const PORTRAIT_WIDE_SHOT = {
  position: [3.0, 1.3, 3.0],
  target: [0.5, 1.2, -0.65],
} as const;
