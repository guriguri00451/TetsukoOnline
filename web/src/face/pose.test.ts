import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  PITCH_SKIP_THRESHOLD_DEG,
  YAW_SKIP_THRESHOLD_DEG,
  clampTranslation,
  getYawPitchDegrees,
  matrixToHeadPose,
  shouldSkipUnwrap,
  smoothQuaternion,
  splitNeckHead,
} from './pose';

const DEG = Math.PI / 180;
const quatFromEuler = (xDeg: number, yDeg: number, zDeg = 0) =>
  new Quaternion().setFromEuler(new Euler(xDeg * DEG, yDeg * DEG, zDeg * DEG, 'YXZ'));

describe('matrixToHeadPose', () => {
  it('単位行列は回転なし・移動なしになる', () => {
    const { rotation, translation } = matrixToHeadPose(new Matrix4().elements);
    expect(rotation.angleTo(new Quaternion())).toBeCloseTo(0);
    expect(translation.length()).toBeCloseTo(0);
  });

  it('列優先の平行移動 cm を m に変換する', () => {
    const data = new Matrix4().makeTranslation(10, -20, -30).elements;
    const { translation } = matrixToHeadPose(data);
    expect(translation.toArray()).toEqual([
      expect.closeTo(0.1),
      expect.closeTo(-0.2),
      expect.closeTo(-0.3),
    ]);
  });

  it('スケールが含まれていても回転は単位クォータニオンのまま取り出せる', () => {
    const expected = quatFromEuler(10, 20, 0);
    const data = new Matrix4().compose(
      new Vector3(),
      expected,
      new Vector3(1.2, 1.2, 1.2),
    ).elements;
    const { rotation } = matrixToHeadPose(data);
    expect(rotation.length()).toBeCloseTo(1);
    expect(rotation.angleTo(expected)).toBeCloseTo(0);
  });

  it('要素数が 16 でないと、要素数を含むエラーになる', () => {
    expect(() => matrixToHeadPose([1, 2, 3])).toThrow(/16 elements, got 3/);
  });
});

describe('getYawPitchDegrees', () => {
  it('yaw と pitch を度で取り出す', () => {
    const { yawDeg, pitchDeg } = getYawPitchDegrees(quatFromEuler(15, 25));
    expect(yawDeg).toBeCloseTo(25);
    expect(pitchDeg).toBeCloseTo(15);
  });
});

describe('shouldSkipUnwrap', () => {
  it('yaw 45° はスキップする', () => {
    expect(shouldSkipUnwrap(45, 0)).toBe(true);
  });
  it('yaw 30° はスキップしない', () => {
    expect(shouldSkipUnwrap(30, 0)).toBe(false);
  });
  it('yaw がしきい値ちょうどならスキップしない', () => {
    expect(shouldSkipUnwrap(YAW_SKIP_THRESHOLD_DEG, 0)).toBe(false);
  });
  it('pitch がしきい値ちょうどならスキップしない', () => {
    expect(shouldSkipUnwrap(0, PITCH_SKIP_THRESHOLD_DEG)).toBe(false);
  });
  it('pitch がしきい値を超えたらスキップする', () => {
    expect(shouldSkipUnwrap(0, PITCH_SKIP_THRESHOLD_DEG + 0.1)).toBe(true);
  });
  it('負の方向も絶対値で判定する', () => {
    expect(shouldSkipUnwrap(-45, 0)).toBe(true);
    expect(shouldSkipUnwrap(0, -31)).toBe(true);
  });
});

describe('splitNeckHead', () => {
  it('首×頭の合成が元の回転に一致する', () => {
    const rotation = quatFromEuler(20, 60, 10);
    const { neck, head } = splitNeckHead(rotation);
    expect(neck.clone().multiply(head).angleTo(rotation)).toBeCloseTo(0);
  });

  it('首は元の回転の 3 割の角度になる', () => {
    const rotation = quatFromEuler(0, 50);
    const { neck } = splitNeckHead(rotation);
    expect(neck.angleTo(new Quaternion()) / rotation.angleTo(new Quaternion())).toBeCloseTo(0.3);
  });

  it('回転なしなら首も頭も回転なし', () => {
    const { neck, head } = splitNeckHead(new Quaternion());
    expect(neck.angleTo(new Quaternion())).toBeCloseTo(0);
    expect(head.angleTo(new Quaternion())).toBeCloseTo(0);
  });
});

describe('clampTranslation', () => {
  it('上限を超える移動は上限の長さに収まる', () => {
    const clamped = clampTranslation(new Vector3(3, 4, 0), 0.5);
    expect(clamped.length()).toBeCloseTo(0.5);
  });

  it('上限以内の移動はそのまま', () => {
    const clamped = clampTranslation(new Vector3(0.1, 0, 0), 0.5);
    expect(clamped.x).toBeCloseTo(0.1);
  });

  it('入力の Vector3 を書き換えない', () => {
    const input = new Vector3(3, 4, 0);
    clampTranslation(input, 0.5);
    expect(input.length()).toBeCloseTo(5);
  });
});

describe('smoothQuaternion', () => {
  const target = quatFromEuler(0, 80);
  it('alpha 0 なら現在値のまま', () => {
    expect(smoothQuaternion(new Quaternion(), target, 0).angleTo(new Quaternion())).toBeCloseTo(0);
  });
  it('alpha 1 なら目標に一致する', () => {
    expect(smoothQuaternion(new Quaternion(), target, 1).angleTo(target)).toBeCloseTo(0);
  });
  it('alpha 0.5 なら中間の角度になる', () => {
    const half = smoothQuaternion(new Quaternion(), target, 0.5);
    expect(half.angleTo(new Quaternion())).toBeCloseTo(target.angleTo(new Quaternion()) / 2);
  });
});
