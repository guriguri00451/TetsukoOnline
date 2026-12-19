import { describe, expect, it } from 'vitest';
import { sampleCameraPath, validateCameraPath, type CameraKeyframe } from './cameraPath';

const KEYFRAMES = [
  { timeMs: 1000, position: [0, 0, 0], target: [0, 0, -10], easing: 'linear' },
  { timeMs: 2000, position: [10, 2, 0], target: [10, 0, -10], easing: 'easeInOut' },
  { timeMs: 4000, position: [10, 2, 8], target: [0, 0, 0], easing: 'linear' },
] satisfies CameraKeyframe[];

describe('sampleCameraPath', () => {
  it('returns the first keyframe at its time', () => {
    const pose = sampleCameraPath(KEYFRAMES, 1000);
    expect(pose).toEqual({ position: [0, 0, 0], target: [0, 0, -10] });
  });

  it('interpolates linearly in the middle of a linear segment', () => {
    const pose = sampleCameraPath(KEYFRAMES, 1500);
    expect(pose).toEqual({ position: [5, 1, 0], target: [5, 0, -10] });
  });

  it('uses the easing of the segment start keyframe', () => {
    // 2000→4000 の区間は始点（2000ms）の easeInOut：progress 0.25 → 0.15625、z は 0→8
    const pose = sampleCameraPath(KEYFRAMES, 2500);
    expect(pose.position[2]).toBeCloseTo(8 * 0.15625);
  });

  it('applies smoothstep on an easeInOut segment', () => {
    const keyframes: CameraKeyframe[] = [
      { timeMs: 0, position: [0, 0, 0], target: [0, 0, 0], easing: 'easeInOut' },
      { timeMs: 1000, position: [8, 0, 0], target: [0, 0, 0], easing: 'linear' },
    ];
    expect(sampleCameraPath(keyframes, 250).position[0]).toBeCloseTo(8 * 0.15625);
  });

  it('returns the last keyframe at its time', () => {
    const pose = sampleCameraPath(KEYFRAMES, 4000);
    expect(pose).toEqual({ position: [10, 2, 8], target: [0, 0, 0] });
  });

  it('clamps to the first keyframe before the start', () => {
    expect(sampleCameraPath(KEYFRAMES, -500).position).toEqual([0, 0, 0]);
  });

  it('clamps to the last keyframe after the end', () => {
    expect(sampleCameraPath(KEYFRAMES, 99999).position).toEqual([10, 2, 8]);
  });

  it('returns the single keyframe for any time', () => {
    const single: CameraKeyframe[] = [KEYFRAMES[0]!];
    expect(sampleCameraPath(single, 5000).position).toEqual([0, 0, 0]);
  });
});

describe('validateCameraPath', () => {
  it('throws when keyframes are not in ascending time order', () => {
    const reversed = [KEYFRAMES[1]!, KEYFRAMES[0]!];
    expect(() => validateCameraPath(reversed)).toThrow(/昇順/);
  });

  it('throws when two keyframes share the same time', () => {
    const duplicated = [KEYFRAMES[0]!, { ...KEYFRAMES[1]!, timeMs: 1000 }];
    expect(() => sampleCameraPath(duplicated, 1000)).toThrow(/昇順/);
  });

  it('throws when there are no keyframes', () => {
    expect(() => validateCameraPath([])).toThrow(/空/);
  });
});
