import { describe, expect, it } from 'vitest';
import {
  FACE_LANDMARK_COUNT,
  FACE_MESH_VERTEX_COUNT,
  dropIrisLandmarks,
  landmarksToTexcoords,
} from './landmarks';

const makeLandmarks = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ x: i / 1000, y: 0.25, z: 0, visibility: 1 }));

describe('dropIrisLandmarks', () => {
  it('drops the 10 iris points from 478 landmarks', () => {
    expect(dropIrisLandmarks(makeLandmarks(FACE_LANDMARK_COUNT))).toHaveLength(
      FACE_MESH_VERTEX_COUNT,
    );
  });

  it('keeps the first 468 points in order', () => {
    const result = dropIrisLandmarks(makeLandmarks(FACE_LANDMARK_COUNT));
    expect(result[467]?.x).toBe(0.467);
  });

  it('throws when fewer than 478 points are given', () => {
    expect(() => dropIrisLandmarks(makeLandmarks(468))).toThrow(/478/);
  });
});

describe('landmarksToTexcoords', () => {
  it('returns a Float32Array of length 468*2', () => {
    const result = landmarksToTexcoords(makeLandmarks(FACE_LANDMARK_COUNT));
    expect(result).toBeInstanceOf(Float32Array);
    expect(result).toHaveLength(FACE_MESH_VERTEX_COUNT * 2);
  });

  it('flips y (t = 1 - y, paired with UNPACK_FLIP_Y_WEBGL in unwrap.ts) and keeps x', () => {
    const result = landmarksToTexcoords([
      { x: 0.1, y: 0 },
      { x: 0.5, y: 1 },
      ...makeLandmarks(FACE_LANDMARK_COUNT - 2),
    ]);
    expect([result[0], result[1], result[2], result[3]]).toEqual([
      Math.fround(0.1),
      1,
      Math.fround(0.5),
      0,
    ]);
  });

  it('discards iris points (indices 468 and above)', () => {
    const landmarks = makeLandmarks(FACE_LANDMARK_COUNT).map((l, i) =>
      i >= 468 ? { ...l, x: 9 } : l,
    );
    expect(Math.max(...landmarksToTexcoords(landmarks))).toBeLessThan(2);
  });

  it('throws when fewer than 478 points are given', () => {
    expect(() => landmarksToTexcoords(makeLandmarks(100))).toThrow(/478/);
  });

  it('writes into the provided output buffer', () => {
    const out = new Float32Array(FACE_MESH_VERTEX_COUNT * 2);
    expect(landmarksToTexcoords(makeLandmarks(FACE_LANDMARK_COUNT), out)).toBe(out);
  });
});
