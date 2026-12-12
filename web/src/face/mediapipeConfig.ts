/**
 * MediaPipe の CDN 設定（M0 の決定: wasm・モデルとも CDN から読む）。
 * MEDIAPIPE_VERSION は web/package.json の `@mediapipe/tasks-vision` と必ず一致させること
 * （JS 本体と wasm のバージョンがずれると初期化に失敗する。package.json は完全固定にしてある）。
 */
export const MEDIAPIPE_VERSION = '1.2.3';

export const MEDIAPIPE_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;

export const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
