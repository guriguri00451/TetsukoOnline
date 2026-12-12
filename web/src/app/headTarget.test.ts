import { describe, expect, it } from 'vitest';
import { Matrix4, Quaternion, Vector3 } from 'three';
import {
  MAX_TRANSLATION_METERS,
  computeHeadTarget,
  createLostTarget,
  createRestTarget,
  determineFaceStatus,
  stepTowardTarget,
} from './headTarget';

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
    const { yawDeg } = computeHeadTarget(matrixData(Math.PI / 6, new Vector3()));
    expect(yawDeg).toBeCloseTo(30, 3);
  });
  it('clamps translation to the maximum length', () => {
    const { target } = computeHeadTarget(matrixData(0, new Vector3(100, 0, 0)));
    expect(target.translation.length()).toBeCloseTo(MAX_TRANSLATION_METERS, 6);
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
    const { target } = computeHeadTarget(matrixData(Math.PI / 3, new Vector3()));
    const next = stepTowardTarget(createRestTarget(), target, 0.5);
    expect(next.head.angleTo(target.head)).toBeLessThan(new Quaternion().angleTo(target.head));
  });
  it('returns to the front after repeated steps toward the lost target', () => {
    const { target } = computeHeadTarget(matrixData(Math.PI / 3, new Vector3()));
    let current = target;
    for (let i = 0; i < 60; i++) current = stepTowardTarget(current, createLostTarget());
    expect(current.head.angleTo(new Quaternion())).toBeLessThan(1e-3);
  });
});
