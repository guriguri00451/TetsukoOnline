import { type CameraKeyframe, type CameraPose } from '../studio/cameraPath';
import { WIDE_SHOT } from '../studio/wide';
import { ENTRANCE_START_MS, SEATED_MS, SIT_DOWN_START_MS } from './guestEntrance';

/**
 * OP のカメラワーク。経過時間はゲスト入場（guestEntrance.ts）と同じ OP 経過時間。
 * 値はすべて仮。テストプレイで見ながら調整する。座標は glTF（+Z がカメラ側）。
 *
 * 流れ：wide → 袖（x≈-3.4）側へパン → 歩くゲストを追うドリー → 着席で guest カットへ寄る。
 * WIDE_SHOT が映すのは x≈-1.9〜2.6 なので、袖から入るゲストは入場開始の時点でカメラを袖側へ振っておかないと
 * 画面に入る前の姿を逃す。
 */

/**
 * guest 固定カット（cameras.ts の CamGuest）の位置・注視点。cameras.ts は定数を公開していないので写している。
 * 顔＝座面(-0.97, 0.53, -0.71) の 0.69571 上、カメラはその 1.6m 前（席の yaw=0.5 の向き）。
 * 終点をこれと一致させるのは、E1 で固定カットへ戻したときに画が飛ばないため（テストで cameras.ts と照合する）
 */
export const GUEST_CLOSE_UP = {
  position: [-0.97 + Math.sin(0.5) * 1.6, 1.22571, -0.71 + Math.cos(0.5) * 1.6],
  target: [-0.97, 1.22571, -0.71],
} as const;

/** 歩く間にゲストの胴が画面に収まる注視点の高さ。原点は座面（y=0.53）で、胴・頭はその上 */
const TRACK_TARGET_Y = 0.8;
/** 追う間のカメラの高さと、テーブルより手前（z≥3）に引いた距離。近づくとゲストが画角から外れやすい */
const DOLLY_Y = 1.4;

/**
 * 入場開始までのパン先。ゲストは袖 (-3.4, 1.0) から現れるので、その少し画面内側（x=-2.4）を見る。
 * カメラ位置は wide のまま振るだけにして、パンだと分かる動きにする
 */
const PAN_TARGET = [-2.4, TRACK_TARGET_Y, 0.8] as const;

// 歩行は一定速度（約 0.42m/s）で、袖→(-0.4,1.0)＝10.2s、→(-0.4,-0.3)＝13.3s、→座面＝15s。
// 下の時刻はそれぞれゲストがその地点に着く時刻に合わせてある。
const GUEST_AT_X_MINUS_1_9_MS = 6600;
const GUEST_AT_FIRST_CORNER_MS = 10200;
const GUEST_AT_SECOND_CORNER_MS = 13300;

export const OPENING_CAMERA_PATH: readonly CameraKeyframe[] = [
  { timeMs: 0, position: WIDE_SHOT.position, target: WIDE_SHOT.target, easing: 'easeInOut' },
  {
    timeMs: ENTRANCE_START_MS,
    position: WIDE_SHOT.position,
    target: PAN_TARGET,
    easing: 'linear',
  },
  {
    timeMs: GUEST_AT_X_MINUS_1_9_MS,
    position: [-0.2, DOLLY_Y, 3.7],
    target: [-1.7, TRACK_TARGET_Y, 0.8],
    easing: 'linear',
  },
  {
    timeMs: GUEST_AT_FIRST_CORNER_MS,
    position: [0.2, DOLLY_Y, 3.5],
    target: [-0.6, TRACK_TARGET_Y, 0.5],
    easing: 'linear',
  },
  {
    timeMs: GUEST_AT_SECOND_CORNER_MS,
    position: [0.1, DOLLY_Y, 3.2],
    target: [-0.7, TRACK_TARGET_Y, -0.1],
    easing: 'linear',
  },
  {
    timeMs: SIT_DOWN_START_MS,
    position: [0.0, DOLLY_Y, 3.0],
    target: [-0.97, TRACK_TARGET_Y, -0.71],
    easing: 'easeInOut',
  },
  {
    timeMs: SEATED_MS,
    position: GUEST_CLOSE_UP.position,
    target: GUEST_CLOSE_UP.target,
    easing: 'linear',
  },
];

/** OP 中（着席完了前）か。true の間はカメラパスを優先し、CameraDirector の結果を使わない */
export function isOpeningCameraActive(elapsedMs: number): boolean {
  return elapsedMs < SEATED_MS;
}

/**
 * 縦画面の画面表示用に、横用のパスを引きに直す。録画は横のままなので録画には使わない。
 * 縦長の画面は横の画角が 34°（横画面の 16:9 では約 51°）しかなく、横用のパスのままだと歩くゲストが横に外れる。
 * 注視点はそのまま、カメラを注視点から遠ざけて同じ横幅が映るようにする。
 * 始点・終点は縦用の固定カット（引き・ゲストの寄り）に差し替える。終端で固定カットへ戻るときに画が飛ばない
 */
export function toPortraitPath(
  landscape: readonly CameraKeyframe[],
  portraitCuts: { wide: CameraPose; guest: CameraPose },
  pullBack: number = PORTRAIT_PULL_BACK,
): CameraKeyframe[] {
  const lastIndex = landscape.length - 1;
  return landscape.map((keyframe, index) => {
    if (index === 0) return { ...keyframe, ...portraitCuts.wide };
    if (index === lastIndex) return { ...keyframe, ...portraitCuts.guest };
    const [px, py, pz] = keyframe.position;
    const [tx, ty, tz] = keyframe.target;
    return {
      ...keyframe,
      position: [tx + (px - tx) * pullBack, ty + (py - ty) * pullBack, tz + (pz - tz) * pullBack],
    };
  });
}

/** 横の画角 51°（16:9・縦 fov 30°）と縦画面の 34° の tan の比 */
export const PORTRAIT_PULL_BACK = 1.3;
