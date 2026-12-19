import { describe, expect, it } from 'vitest';
import { Matrix4, Quaternion, Vector3 } from 'three';
import {
  MAX_TRANSLATION_METERS,
  POSE_SMOOTHING_ALPHA,
  computeHeadTarget,
  createLostTarget,
  createRestTarget,
  determineFaceStatus,
  stepTowardTarget,
} from './headTarget';
import { MAX_FRAME_DT_MS, frameAlpha } from '../face/math';

function matrixData(yawRad: number, translationCm: Vector3): number[] {
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yawRad);
  return new Matrix4().compose(translationCm, rotation, new Vector3(1, 1, 1)).toArray();
}

describe('determineFaceStatus', () => {
  it('returns LOST when no face is visible even if unwrap flag is true', () => {
    expect(determineFaceStatus(false, true)).toBe('LOST');
  });
  it('returns SKIPPED when the face is visible but unwrap was not drawn', () => {
    expect(determineFaceStatus(true, false)).toBe('SKIPPED');
  });
  it('returns TRACKING when the face is visible and unwrap was drawn', () => {
    expect(determineFaceStatus(true, true)).toBe('TRACKING');
  });
});

describe('computeHeadTarget', () => {
  it('reports yaw in degrees from the matrix rotation', () => {
    const { yawDeg } = computeHeadTarget(matrixData(Math.PI / 6, new Vector3()), null);
    expect(yawDeg).toBeCloseTo(30, 3);
  });
  it('gives zero relative translation on the first frame regardless of absolute position', () => {
    const { target, baseline } = computeHeadTarget(matrixData(0, new Vector3(0, 0, -50)), null);
    expect(target.translation.length()).toBe(0);
    expect(baseline.z).toBeCloseTo(-0.5, 6);
  });
  it('gives 0.01 m relative translation after a 1 cm move from the baseline', () => {
    const first = computeHeadTarget(matrixData(0, new Vector3(0, 0, -50)), null);
    const moved = computeHeadTarget(matrixData(0, new Vector3(1, 0, -50)), first.baseline);
    expect(moved.target.translation.x).toBeCloseTo(0.01, 6);
  });
  it('clamps a large move from the baseline to the maximum length', () => {
    const first = computeHeadTarget(matrixData(0, new Vector3(0, 0, -50)), null);
    const moved = computeHeadTarget(matrixData(0, new Vector3(100, 0, -50)), first.baseline);
    expect(moved.target.translation.length()).toBeCloseTo(MAX_TRANSLATION_METERS, 6);
  });
  it('retakes the baseline when called with null after a lost face', () => {
    const first = computeHeadTarget(matrixData(0, new Vector3(0, 0, -50)), null);
    const reacquired = computeHeadTarget(matrixData(0, new Vector3(30, 0, -50)), null);
    expect(reacquired.target.translation.length()).toBe(0);
    expect(reacquired.baseline.x).not.toBeCloseTo(first.baseline.x, 3);
  });
});

describe('createLostTarget', () => {
  it('has identity rotations and zero translation', () => {
    const target = createLostTarget();
    expect(target.neck.angleTo(new Quaternion())).toBe(0);
    expect(target.head.angleTo(new Quaternion())).toBe(0);
    expect(target.translation.length()).toBe(0);
  });
});

describe('stepTowardTarget', () => {
  it('moves the rotation closer to the target without overshooting', () => {
    const { target } = computeHeadTarget(matrixData(Math.PI / 3, new Vector3()), null);
    const next = stepTowardTarget(createRestTarget(), target, 1000 / 60);
    expect(next.head.angleTo(target.head)).toBeLessThan(new Quaternion().angleTo(target.head));
  });
  it('returns to the front after repeated steps toward the lost target', () => {
    const { target } = computeHeadTarget(matrixData(Math.PI / 3, new Vector3()), null);
    let current = target;
    for (let i = 0; i < 60; i++) current = stepTowardTarget(current, createLostTarget());
    expect(current.head.angleTo(new Quaternion())).toBeLessThan(1e-3);
  });
  it('uses the base alpha at 60Hz', () => {
    const target = { ...createRestTarget(), translation: new Vector3(0.01, 0, 0) };
    const next = stepTowardTarget(createRestTarget(), target, 1000 / 60);
    expect(next.translation.x).toBeCloseTo(0.01 * POSE_SMOOTHING_ALPHA, 12);
  });
  it('converges to about the same value after 200ms at 30/60/120Hz (tolerance 1e-9)', () => {
    const target = { ...createRestTarget(), translation: new Vector3(0.02, 0, 0) };
    const [x30, x60, x120] = [30, 60, 120].map((hz) => {
      let current = createRestTarget();
      for (let i = 0; i < Math.round(0.2 * hz); i++) {
        current = stepTowardTarget(current, target, 1000 / hz);
      }
      return current.translation.x;
    });
    expect(Math.abs(x30! - x60!)).toBeLessThan(1e-9);
    expect(Math.abs(x120! - x60!)).toBeLessThan(1e-9);
  });
  it('treats dt above the limit as the limit', () => {
    const target = { ...createRestTarget(), translation: new Vector3(1, 0, 0) };
    const next = stepTowardTarget(createRestTarget(), target, 10_000);
    expect(next.translation.x).toBeCloseTo(frameAlpha(POSE_SMOOTHING_ALPHA, MAX_FRAME_DT_MS), 12);
  });
});
