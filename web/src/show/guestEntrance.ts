import { GUEST_AVATAR_SCALE, SEAT_LAYOUT } from '../studio/seats';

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
  /** クリップ先頭からの秒数（再生速度を掛けたあと）。Walk / Seated はループなので呼び出し側で剰余を取る */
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

interface Leg {
  from: Point2;
  to: Point2;
  startM: number;
  endM: number;
  /** yaw 0 は +Z、+yaw は +X 側へ回る（Object3D.rotation.y と同じ） */
  headingRad: number;
}

/** 添字アクセスを避けて（noUncheckedIndexedAccess）、隣り合う 2 点を区間にする */
function toLegs(path: readonly Point2[]): Leg[] {
  let travelledM = 0;
  return path.flatMap((from, i) => {
    const to = path[i + 1];
    if (to === undefined) return [];
    const startM = travelledM;
    travelledM += Math.hypot(to[0] - from[0], to[1] - from[1]);
    return [
      {
        from,
        to,
        startM,
        endM: travelledM,
        headingRad: Math.atan2(to[0] - from[0], to[1] - from[1]),
      },
    ];
  });
}

const LEGS = toLegs(ENTRANCE_PATH);

export const PATH_LENGTH_M = LEGS.reduce((total, leg) => total + (leg.endM - leg.startM), 0);

/**
 * 歩く速さ（m/s）。一定で、入場開始から SitDown 開始までちょうど経路を歩き切る値。
 * 速さは経路の長さと時刻で決まるので、アバターの拡大率が変わっても動かさない（着席は 15.0s のまま）。
 * 足が滑らないよう合わせるのは Walk の再生速度のほう（WALK_CLIP_RATE）
 */
export const WALK_SPEED_MPS = PATH_LENGTH_M / ((SIT_DOWN_START_MS - ENTRANCE_START_MS) / 1000);

/** Walk クリップの 1 周期（s）。A2 が 2.0s で作った */
export const WALK_CLIP_CYCLE_SEC = 2.0;
/** 拡大率 1.0 のとき Walk の 1 周期で体が進む距離（m）。A2 が 0.42m/s × 2.0s で歩幅を合わせた */
export const WALK_STRIDE_AT_UNIT_SCALE_M = 0.84;
/** 今の拡大率での 1 周期の歩幅。足の振り幅は体と一緒に拡大されるので比例する */
export const WALK_STRIDE_M = WALK_STRIDE_AT_UNIT_SCALE_M * GUEST_AVATAR_SCALE;

/**
 * Walk の再生速度（1 = クリップの速さ）。歩幅×この値÷周期 ＝ 進む速さ（WALK_SPEED_MPS）になる値で、足が床で滑らない。
 * 拡大率 1.3 だと歩幅が 1.3 倍になるので、0.42m/s のままなら 1/1.3 倍の速さで再生する
 */
export const WALK_CLIP_RATE = (WALK_SPEED_MPS * WALK_CLIP_CYCLE_SEC) / WALK_STRIDE_M;

/**
 * 入場開始時の Walk の位相ずれ（s）。SitDown の始端は Walk の位相 0 と同じ姿勢なので、
 * 歩き終わり（SIT_DOWN_START_MS）でちょうど周期の頭に着くよう、先頭をずらして始める。
 * 入場開始のときは袖（画面外）にいるので、途中の位相から始まっても見えない
 */
export const WALK_PHASE_OFFSET_SEC = (() => {
  const walkSec = (SIT_DOWN_START_MS - ENTRANCE_START_MS) / 1000;
  const playedSec = walkSec * WALK_CLIP_RATE;
  return Math.ceil(playedSec / WALK_CLIP_CYCLE_SEC) * WALK_CLIP_CYCLE_SEC - playedSec;
})();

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

interface YawKey {
  distanceM: number;
  yawRad: number;
}

/** 区間の向きを基に、角の前後・到着前に向きを変えるキーを並べる（角度は未展開） */
function rawYawKeys(): YawKey[] {
  return LEGS.flatMap((leg, i): YawKey[] => {
    const start: YawKey[] = i === 0 ? [{ distanceM: 0, yawRad: leg.headingRad }] : [];
    const next = LEGS[i + 1];
    if (next === undefined) {
      return [
        ...start,
        { distanceM: leg.endM - SEAT_TURN_M, yawRad: leg.headingRad },
        { distanceM: leg.endM, yawRad: SEAT_LAYOUT.guest.yawRad },
      ];
    }
    return [
      ...start,
      { distanceM: leg.endM - CORNER_BLEND_M, yawRad: leg.headingRad },
      { distanceM: leg.endM + CORNER_BLEND_M, yawRad: next.headingRad },
    ];
  });
}

/** 最短回りで連続になるよう、前のキーとの差を -π..π にして足し上げる */
function buildYawKeys(): YawKey[] {
  let previousRaw: number | undefined;
  let unwrapped = 0;
  return rawYawKeys().map((key) => {
    unwrapped =
      previousRaw === undefined ? key.yawRad : unwrapped + wrapToPi(key.yawRad - previousRaw);
    previousRaw = key.yawRad;
    return { distanceM: key.distanceM, yawRad: unwrapped };
  });
}

const YAW_KEYS = buildYawKeys();

function yawAtDistance(distanceM: number): number {
  for (const [i, to] of YAW_KEYS.entries()) {
    const from = YAW_KEYS[i - 1];
    if (from === undefined || distanceM > to.distanceM) continue;
    const span = to.distanceM - from.distanceM;
    const t = span === 0 ? 1 : smoothstep((distanceM - from.distanceM) / span);
    return wrapToPi(from.yawRad + (to.yawRad - from.yawRad) * t);
  }
  return wrapToPi(SEAT_LAYOUT.guest.yawRad);
}

function positionAtDistance(distanceM: number): Point2 {
  const leg = LEGS.find((candidate) => distanceM <= candidate.endM);
  if (leg === undefined) return SEAT;
  const t = Math.max(0, (distanceM - leg.startM) / (leg.endM - leg.startM));
  return [leg.from[0] + (leg.to[0] - leg.from[0]) * t, leg.from[1] + (leg.to[1] - leg.from[1]) * t];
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
      clipTimeSec: WALK_PHASE_OFFSET_SEC + walkSec * WALK_CLIP_RATE,
      phase: 'walking',
    };
  }
  if (elapsedMs < SEATED_MS) {
    return seatedState('sitting', 'SitDown', (elapsedMs - SIT_DOWN_START_MS) / 1000);
  }
  return seatedState('seated', 'Seated', (elapsedMs - SEATED_MS) / 1000);
}
