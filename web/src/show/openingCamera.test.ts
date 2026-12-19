import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { createCameraNodes, findCameraNodes } from '../studio/cameras';
import { sampleCameraPath, validateCameraPath } from '../studio/cameraPath';
import { WIDE_SHOT } from '../studio/wide';
import { ENTRANCE_START_MS, guestEntranceAt, SIT_DOWN_START_MS } from './guestEntrance';
import { isOpeningCameraActive, OPENING_CAMERA_PATH } from './openingCamera';

const CAMERA_FOV_DEG = 30;
const STEP_MS = 500;
const POSITION_EPSILON = 1e-6;

function nodeForward(cut: 'wide' | 'guest') {
  const node = findCameraNodes(createCameraNodes())[cut];
  node.updateMatrixWorld(true);
  return {
    position: node.position.clone(),
    forward: new Vector3(0, 0, -1).applyQuaternion(node.quaternion),
  };
}

function angleToGuestDeg(elapsedMs: number): number {
  const pose = sampleCameraPath(OPENING_CAMERA_PATH, elapsedMs);
  const eye = new Vector3(...pose.position);
  const forward = new Vector3(...pose.target).sub(eye).normalize();
  const toGuest = new Vector3(...guestEntranceAt(elapsedMs).position).sub(eye).normalize();
  return (forward.angleTo(toGuest) * 180) / Math.PI;
}

describe('OPENING_CAMERA_PATH', () => {
  it('passes validateCameraPath with ascending keyframes', () => {
    expect(() => validateCameraPath(OPENING_CAMERA_PATH)).not.toThrow();
  });

  it('starts at the wide shot position and target', () => {
    const start = sampleCameraPath(OPENING_CAMERA_PATH, 0);
    expect(start).toEqual({ position: [...WIDE_SHOT.position], target: [...WIDE_SHOT.target] });
  });

  it('ends at the position and look direction of the guest cut', () => {
    const end = sampleCameraPath(OPENING_CAMERA_PATH, Number.MAX_SAFE_INTEGER);
    const guestCut = nodeForward('guest');
    const forward = new Vector3(...end.target).sub(new Vector3(...end.position)).normalize();
    expect(new Vector3(...end.position).distanceTo(guestCut.position)).toBeLessThan(
      POSITION_EPSILON,
    );
    expect(forward.distanceTo(guestCut.forward)).toBeLessThan(POSITION_EPSILON);
  });

  const walkingTimes = Array.from(
    { length: (SIT_DOWN_START_MS - ENTRANCE_START_MS) / STEP_MS + 1 },
    (_, i) => ENTRANCE_START_MS + i * STEP_MS,
  );
  it.each(walkingTimes)('keeps the guest within half the fov at %dms', (elapsedMs) => {
    expect(angleToGuestDeg(elapsedMs)).toBeLessThanOrEqual(CAMERA_FOV_DEG / 2);
  });
});

describe('isOpeningCameraActive', () => {
  it('is true at 0ms', () => {
    expect(isOpeningCameraActive(0)).toBe(true);
  });

  it('is true at 17999ms', () => {
    expect(isOpeningCameraActive(17999)).toBe(true);
  });

  it('is false at 18000ms', () => {
    expect(isOpeningCameraActive(18000)).toBe(false);
  });
});
