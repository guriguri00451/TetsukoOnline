import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

/** canonical face mesh の頂点数。Face Landmarker の 478 点のうち先頭 468 点がこれに対応する */
export const FACE_MESH_VERTEX_COUNT = 468;
/** 虹彩（468〜477）を含む Face Landmarker の出力点数 */
export const FACE_LANDMARK_COUNT = 478;

/** 虹彩を捨てて 468 点にする。点数が足りなければ canonical の添字対応が崩れるのでエラーにする */
export function dropIrisLandmarks(
  landmarks: readonly NormalizedLandmark[],
): readonly NormalizedLandmark[] {
  if (landmarks.length < FACE_LANDMARK_COUNT) {
    throw new Error(
      `face landmarks must have at least ${FACE_LANDMARK_COUNT} points, got ${landmarks.length}`,
    );
  }
  return landmarks.slice(0, FACE_MESH_VERTEX_COUNT);
}

/**
 * ランドマーク（左上原点・y 下向きの正規化座標）を展開シェーダの texcoord 配列（468×2）に詰める。
 * y は反転する（t = 1 - y）。unwrap.ts が texImage2D を UNPACK_FLIP_Y_WEBGL=true で呼ぶため、
 * 映像の最上行が t=1 になる。この前提とセットで成り立つので、どちらか一方だけ変えない。
 * x は反転しない（送るテクスチャは鏡像にしない。TECH 3.2）。
 * `out` を渡すと毎フレームの確保を避けて再利用できる。
 */
export function landmarksToTexcoords(
  landmarks: readonly Pick<NormalizedLandmark, 'x' | 'y'>[],
  out: Float32Array = new Float32Array(FACE_MESH_VERTEX_COUNT * 2),
): Float32Array {
  if (landmarks.length < FACE_LANDMARK_COUNT) {
    throw new Error(
      `face landmarks must have at least ${FACE_LANDMARK_COUNT} points, got ${landmarks.length}`,
    );
  }
  if (out.length !== FACE_MESH_VERTEX_COUNT * 2) {
    throw new Error(`out must have length ${FACE_MESH_VERTEX_COUNT * 2}, got ${out.length}`);
  }
  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    const landmark = landmarks[i];
    if (landmark === undefined) throw new Error(`landmark ${i} is missing`);
    out[i * 2] = landmark.x;
    out[i * 2 + 1] = 1 - landmark.y;
  }
  return out;
}
