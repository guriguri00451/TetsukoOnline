import { describe, expect, it } from 'vitest';
import { GUEST_AVATAR_SCALE, SEAT_LAYOUT } from '../studio/seats';
import {
  ENTRANCE_PATH,
  ENTRANCE_START_MS,
  GLASS_TABLE,
  SEATED_MS,
  SIT_DOWN_START_MS,
  WALK_CLIP_CYCLE_SEC,
  WALK_CLIP_RATE,
  WALK_PHASE_OFFSET_SEC,
  WALK_SPEED_MPS,
  WALK_STRIDE_AT_UNIT_SCALE_M,
  WALK_STRIDE_M,
  WINGS,
  guestEntranceAt,
} from './guestEntrance';

const OP_END_MS = 33_000;
const FRAME_MS = 1000 / 60;
const BODY_MARGIN_M = 0.1;

function wrapToPi(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** 天板のローカル座標へ直して、矩形（＋余白）の内側か調べる */
function isInsideTable(x: number, z: number, marginM: number): boolean {
  const dx = x - GLASS_TABLE.center[0];
  const dz = z - GLASS_TABLE.center[1];
  const cos = Math.cos(GLASS_TABLE.rotationRad);
  const sin = Math.sin(GLASS_TABLE.rotationRad);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return (
    Math.abs(localX) < GLASS_TABLE.halfWidthM + marginM &&
    Math.abs(localZ) < GLASS_TABLE.halfDepthM + marginM
  );
}

describe('Walk の再生速度（足が滑らない関係）', () => {
  it('歩幅 × 再生速度 ÷ 周期 ＝ 進む速さ になる（足が床で滑らない）', () => {
    const footSpeedMps = (WALK_STRIDE_M * WALK_CLIP_RATE) / WALK_CLIP_CYCLE_SEC;

    expect(footSpeedMps).toBeCloseTo(WALK_SPEED_MPS, 9);
  });

  it('歩幅はゲストの拡大率に比例する', () => {
    expect(WALK_STRIDE_M).toBeCloseTo(WALK_STRIDE_AT_UNIT_SCALE_M * GUEST_AVATAR_SCALE, 9);
  });

  it('拡大率 1.3 では等倍より遅く再生する（1.3 倍の歩幅を同じ速さで進めるため）', () => {
    expect(WALK_CLIP_RATE).toBeLessThan(1);
    expect(WALK_CLIP_RATE).toBeCloseTo(1 / GUEST_AVATAR_SCALE, 1);
  });

  it('SitDown の直前（15s）でちょうど Walk の周期の頭に着く（始端の姿勢と同じ）', () => {
    const justBefore = guestEntranceAt(SIT_DOWN_START_MS - 1e-6);

    const phaseSec = justBefore.clipTimeSec % WALK_CLIP_CYCLE_SEC;
    const distanceToCycleStartSec = Math.min(phaseSec, WALK_CLIP_CYCLE_SEC - phaseSec);
    expect(distanceToCycleStartSec).toBeCloseTo(0, 3);
  });

  it('時刻を変えない：入場開始 3s・SitDown 開始 15s・着席完了 18s', () => {
    expect([ENTRANCE_START_MS, SIT_DOWN_START_MS, SEATED_MS]).toEqual([3000, 15_000, 18_000]);
  });

  it('歩いている間の再生位置は単調に進む', () => {
    const early = guestEntranceAt(5000).clipTimeSec;
    const late = guestEntranceAt(5100).clipTimeSec;

    expect(late).toBeGreaterThan(early);
  });
});

describe('guestEntranceAt', () => {
  it('returns offstage at the wings with no clip at 0ms', () => {
    const state = guestEntranceAt(0);

    expect(state.phase).toBe('offstage');
    expect(state.clip).toBeNull();
    expect([state.position[0], state.position[2]]).toEqual([WINGS[0], WINGS[1]]);
  });

  it('stays offstage just before the entrance start', () => {
    expect(guestEntranceAt(ENTRANCE_START_MS - 1).phase).toBe('offstage');
  });

  it('starts walking at the wings exactly at the entrance start', () => {
    const state = guestEntranceAt(ENTRANCE_START_MS);

    expect(state.phase).toBe('walking');
    expect(state.clip).toBe('Walk');
    expect(state.clipTimeSec).toBe(WALK_PHASE_OFFSET_SEC);
    expect([state.position[0], state.position[2]]).toEqual([WINGS[0], WINGS[1]]);
  });

  it('starts SitDown at the seat exactly at the sit-down start', () => {
    const state = guestEntranceAt(SIT_DOWN_START_MS);

    expect(state.phase).toBe('sitting');
    expect(state.clip).toBe('SitDown');
    expect(state.clipTimeSec).toBe(0);
    expect(state.position[0]).toBeCloseTo(SEAT_LAYOUT.guest.position[0], 9);
    expect(state.position[2]).toBeCloseTo(SEAT_LAYOUT.guest.position[2], 9);
  });

  it('keeps the SitDown clock running until the seated moment', () => {
    expect(guestEntranceAt(SEATED_MS - 1).clipTimeSec).toBeCloseTo(2.999, 3);
  });

  it('switches to the Seated clip at the seated moment', () => {
    const state = guestEntranceAt(SEATED_MS);

    expect(state.phase).toBe('seated');
    expect(state.clip).toBe('Seated');
    expect(state.clipTimeSec).toBe(0);
  });

  it('matches SEAT_LAYOUT.guest in position and yaw at the end of the OP', () => {
    const state = guestEntranceAt(OP_END_MS);

    expect(state.position).toEqual(SEAT_LAYOUT.guest.position);
    expect(state.yawRad).toBe(SEAT_LAYOUT.guest.yawRad);
  });

  it('faces the seat yaw by the time SitDown begins', () => {
    const state = guestEntranceAt(SIT_DOWN_START_MS);

    expect(wrapToPi(state.yawRad - SEAT_LAYOUT.guest.yawRad)).toBeCloseTo(0, 9);
  });

  it('walks at the constant speed', () => {
    const before = guestEntranceAt(5000);
    const after = guestEntranceAt(5100);

    const travelledM = Math.hypot(
      after.position[0] - before.position[0],
      after.position[2] - before.position[2],
    );
    expect(travelledM).toBeCloseTo(WALK_SPEED_MPS * 0.1, 6);
  });

  it('faces the direction of travel on the first straight leg', () => {
    const state = guestEntranceAt(ENTRANCE_START_MS + 500);

    expect(state.yawRad).toBeCloseTo(Math.PI / 2, 6);
  });

  it('never moves or turns by a jump between 1/60s frames', () => {
    const maxStepM = WALK_SPEED_MPS * (FRAME_MS / 1000) + 1e-9;
    const maxTurnRad = 0.2;
    let previous = guestEntranceAt(0);
    let worstStepM = 0;
    let worstTurnRad = 0;

    for (let ms = FRAME_MS; ms <= OP_END_MS; ms += FRAME_MS) {
      const current = guestEntranceAt(ms);
      const isStillOffstage = current.phase === 'offstage';
      if (!isStillOffstage) {
        worstStepM = Math.max(
          worstStepM,
          Math.hypot(
            current.position[0] - previous.position[0],
            current.position[2] - previous.position[2],
          ),
        );
        worstTurnRad = Math.max(worstTurnRad, Math.abs(wrapToPi(current.yawRad - previous.yawRad)));
      }
      previous = current;
    }

    expect(worstStepM).toBeLessThanOrEqual(maxStepM);
    expect(worstTurnRad).toBeLessThan(maxTurnRad);
  });

  it('keeps the whole route outside the glass table with a body margin', () => {
    const insideSamples: number[] = [];

    for (let ms = ENTRANCE_START_MS; ms <= SEATED_MS; ms += 10) {
      const [x, , z] = guestEntranceAt(ms).position;
      if (isInsideTable(x, z, BODY_MARGIN_M)) insideSamples.push(ms);
    }

    expect(insideSamples).toEqual([]);
  });

  it('passes in front of the table (z >= 0.9) while crossing it', () => {
    const tableLeftX = GLASS_TABLE.center[0] - GLASS_TABLE.halfWidthM;
    const frontWaypoints = ENTRANCE_PATH.filter(([x]) => x <= tableLeftX);

    expect(frontWaypoints.every(([, z]) => z >= 0.9)).toBe(true);
  });
});
