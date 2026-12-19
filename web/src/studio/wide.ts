/**
 * 2 人（ソファとアームチェアの間は約 2.6m、中央は x≈0.33）が 16:9・fov 30° に収まる引きのカット。CamWide ノードの位置・向きの元。
 * 席の位置（SEAT_LAYOUT）を変えたら引き具合も見直す
 */
export const WIDE_SHOT = { position: [0.33, 1.4, 4.0], target: [0.33, 0.95, -0.6] } as const;
