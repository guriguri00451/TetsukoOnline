import { SEAT_LAYOUT } from '../studio/seats';

/**
 * OP のゲスト入場（袖から歩いてソファに座る）。司会側・ゲスト側が同じ OP 経過時間から
 * 位置と再生位置を計算するので、通信を増やさずに同じ見た目になる。座標は glTF（+Z がカメラ側）。
 */

export type GuestEntrancePhase = 'offstage' | 'walking' | 'sitting' | 'seated';
export type GuestEntranceClip = 'Walk' | 'SitDown' | 'Seated';

export interface GuestEntranceState {
  position: readonly [x: number, y: number, z: number];
  yawRad: number;
  /** 入場前は null（画面外で非表示） */
  clip: GuestEntranceClip | null;
  /** クリップ先頭からの秒数。Walk / Seated はループなので呼び出し側で剰余を取る */
  clipTimeSec: number;
  phase: GuestEntrancePhase;
}

/** 入場開始（袖から現れる）。契約文書「入場タイムライン」 */
export const ENTRANCE_START_MS = 3000;
/** SitDown 開始。このとき座面の位置に着いている */
export const SIT_DOWN_START_MS = 15000;
/** 着席完了。以降は Seated で、自動カメラ切り替えへ戻る */
export const SEATED_MS = 18000;

type Point2 = readonly [x: number, z: number];

/** 袖（画面左の外）。カメラの画角外で、入場前はここに非表示で置く */
export const WINGS: Point2 = [-3.4, 1.0];

/**
 * ガラステーブルの実測。build_set.py の `glass_table`：
 *   Blender 位置 (-2.25 + GUEST_SIDE_SHIFT_X, -0.28)＝(-1.25, -0.28)、Z 回転 +6°、天板 1.30 × 0.64m。
 * Blender は +Y が奥なので glTF の z は -Y → 中心は x=-1.25・z=+0.28、回転は glTF 側で -6°（Y 軸まわり +6°）。
 * 契約文書の「x≈-2.3」は GUEST_SIDE_SHIFT_X（+1.0）を足す前の値で、実際の glb では -1.25。
 */
export const GLASS_TABLE = {
  center: [-1.25, 0.28] as Point2,
  /** 天板の幅（ローカル X）・奥行き（ローカル Z）の半分 */
  halfWidthM: 0.65,
  halfDepthM: 0.32,
  /** Blender の Z 回転（反時計回り）。glTF の z 反転で Y 軸まわりの回転角と同じ値になる */
  rotationRad: (6 * Math.PI) / 180,
} as const;

/** 座面の右側を回り込む x。天板の右端（x≈-0.57）から約 0.17m 空ける */
const APPROACH_X = -0.4;
/** ソファ手前で天板の奥端（z≈-0.11）を過ぎたあと、座面へ斜めに入る点 */
const TURN_Z = -0.3;

const SEAT: Point2 = [SEAT_LAYOUT.guest.position[0], SEAT_LAYOUT.guest.position[2]];
/**
 * 袖 → テーブルの手前（z=1.0 ≥ 0.9）を +X へ → 座面右側で奥へ → 座面。
 * 途中の点はすべてテーブル天板から 0.1m 以上離れる（テストで検証）。
 */
export const ENTRANCE_PATH: readonly Point2[] = [
  WINGS,
  [APPROACH_X, WINGS[1]],
  [APPROACH_X, TURN_Z],
  SEAT,
];

/** 着席動作中の y。アバターの原点は座面なので歩行中も座面の高さのまま（立ち姿の足は Walk クリップ側で下がる） */
const ORIGIN_Y = SEAT_LAYOUT.guest.position[1];

function pathLengthM(path: readonly Point2[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  }
  return total;
}

export const PATH_LENGTH_M = pathLengthM(ENTRANCE_PATH);

/**
 * 歩く速さ（m/s）。一定で、入場開始から SitDown 開始までちょうど経路を歩き切る値。
 * Walk クリップの歩幅は A2 でこの速さに合わせる（歩幅がずれると足が滑る）
 */
export const WALK_SPEED_MPS = PATH_LENGTH_M / ((SIT_DOWN_START_MS - ENTRANCE_START_MS) / 1000);

/** 角（曲がり角）の前後でこの距離をかけて向きを変える */
const CORNER_BLEND_M = 0.2;
/** 座面の向きへ回り始める、到着までの距離 */
const SEAT_TURN_M = 0.4;

function smoothstep(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function wrapToPi(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function segmentHeadings(path: readonly Point2[]): number[] {
  // yaw 0 は +Z、+yaw は +X 側へ回る（Object3D.rotation.y と同じ）
  return path.slice(1).map((end, i) => Math.atan2(end[0] - path[i][0], end[1] - path[i][1]));
}

interface YawKey {
  distanceM: number;
  yawRad: number;
}

/** 最短回りで連続になるよう、前のキーとの差を -π..π にして足し上げる */
function buildYawKeys(path: readonly Point2[]): YawKey[] {
  const headings = segmentHeadings(path);
  const rawKeys: YawKey[] = [{ distanceM: 0, yawRad: headings[0] }];
  let travelledM = 0;
  for (let i = 0; i < headings.length - 1; i++) {
    travelledM += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    rawKeys.push(
      { distanceM: travelledM - CORNER_BLEND_M, yawRad: headings[i] },
      { distanceM: travelledM + CORNER_BLEND_M, yawRad: headings[i + 1] },
    );
  }
  const totalM = pathLengthM(path);
  rawKeys.push(
    { distanceM: totalM - SEAT_TURN_M, yawRad: headings[headings.length - 1] },
    { distanceM: totalM, yawRad: SEAT_LAYOUT.guest.yawRad },
  );
  let unwrapped = rawKeys[0].yawRad;
  return rawKeys.map((key, i) => {
    if (i > 0) unwrapped += wrapToPi(key.yawRad - rawKeys[i - 1].yawRad);
    return { distanceM: key.distanceM, yawRad: unwrapped };
  });
}

const YAW_KEYS = buildYawKeys(ENTRANCE_PATH);

function yawAtDistance(distanceM: number): number {
  const keys = YAW_KEYS;
  if (distanceM <= keys[0].distanceM) return wrapToPi(keys[0].yawRad);
  for (let i = 1; i < keys.length; i++) {
    if (distanceM <= keys[i].distanceM) {
      const span = keys[i].distanceM - keys[i - 1].distanceM;
      const t = span === 0 ? 1 : smoothstep((distanceM - keys[i - 1].distanceM) / span);
      return wrapToPi(keys[i - 1].yawRad + (keys[i].yawRad - keys[i - 1].yawRad) * t);
    }
  }
  return wrapToPi(keys[keys.length - 1].yawRad);
}

function positionAtDistance(distanceM: number): Point2 {
  let remainingM = Math.max(0, distanceM);
  for (let i = 1; i < ENTRANCE_PATH.length; i++) {
    const [fromX, fromZ] = ENTRANCE_PATH[i - 1];
    const [toX, toZ] = ENTRANCE_PATH[i];
    const lengthM = Math.hypot(toX - fromX, toZ - fromZ);
    if (remainingM <= lengthM) {
      const t = remainingM / lengthM;
      return [fromX + (toX - fromX) * t, fromZ + (toZ - fromZ) * t];
    }
    remainingM -= lengthM;
  }
  return SEAT;
}

/** 着席動作中・着席後は座面に固定。SitDown の終端が着席位置に合うよう、体の沈みはクリップ側が持つ */
function seatedState(
  phase: 'sitting' | 'seated',
  clip: GuestEntranceClip,
  clipTimeSec: number,
): GuestEntranceState {
  return {
    position: [SEAT[0], ORIGIN_Y, SEAT[1]],
    yawRad: SEAT_LAYOUT.guest.yawRad,
    clip,
    clipTimeSec,
    phase,
  };
}

export function guestEntranceAt(elapsedMs: number): GuestEntranceState {
  if (elapsedMs < ENTRANCE_START_MS) {
    return {
      position: [WINGS[0], ORIGIN_Y, WINGS[1]],
      yawRad: yawAtDistance(0),
      clip: null,
      clipTimeSec: 0,
      phase: 'offstage',
    };
  }
  if (elapsedMs < SIT_DOWN_START_MS) {
    const walkSec = (elapsedMs - ENTRANCE_START_MS) / 1000;
    const distanceM = walkSec * WALK_SPEED_MPS;
    const [x, z] = positionAtDistance(distanceM);
    return {
      position: [x, ORIGIN_Y, z],
      yawRad: yawAtDistance(distanceM),
      clip: 'Walk',
      clipTimeSec: walkSec,
      phase: 'walking',
    };
  }
  if (elapsedMs < SEATED_MS) {
    return seatedState('sitting', 'SitDown', (elapsedMs - SIT_DOWN_START_MS) / 1000);
  }
  return seatedState('seated', 'Seated', (elapsedMs - SEATED_MS) / 1000);
}
