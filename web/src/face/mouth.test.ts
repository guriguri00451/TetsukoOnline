import { describe, expect, it } from 'vitest';
import { canonicalFace } from './canonicalFace';
import {
  computeMouthDarkness,
  extractMouthInteriorTriangles,
  INNER_LOWER_LIP_RING,
  INNER_UPPER_LIP_RING,
  MOUTH_DARK_FULL_JAW_OPEN,
  MOUTH_DARK_START_JAW_OPEN,
} from './mouth';

describe('inner lip rings', () => {
  const { positions } = canonicalFace;
  const average = (values: number[]): number =>
    values.reduce((sum, v) => sum + v, 0) / values.length;

  it('places the upper ring above the lower ring', () => {
    const upperY = average(INNER_UPPER_LIP_RING.map((i) => positions[i]![1]));
    const lowerY = average(INNER_LOWER_LIP_RING.map((i) => positions[i]![1]));
    expect(upperY).toBeGreaterThan(lowerY);
  });

  it('is nearly left-right symmetric', () => {
    const xs = [...INNER_UPPER_LIP_RING, ...INNER_LOWER_LIP_RING].map((i) => positions[i]![0]);
    expect(Math.abs(average(xs))).toBeLessThan(0.1);
  });
});

describe('extractMouthInteriorTriangles', () => {
  const triangles = extractMouthInteriorTriangles(canonicalFace.indices);
  const ring = new Set<number>([...INNER_UPPER_LIP_RING, ...INNER_LOWER_LIP_RING]);

  it('finds at least one triangle in the canonical mesh', () => {
    expect(triangles.length).toBeGreaterThanOrEqual(1);
  });

  it('only returns triangles whose vertices are all on the inner lip ring', () => {
    expect(triangles.every((triangle) => triangle.every((v) => ring.has(v)))).toBe(true);
  });

  it('skips a triangle that has one vertex outside the ring', () => {
    expect(extractMouthInteriorTriangles([13, 14, 0])).toEqual([]);
  });
});

describe('computeMouthDarkness', () => {
  it('is 0 when closed and at the start threshold', () => {
    expect(computeMouthDarkness(0)).toBe(0);
    expect(computeMouthDarkness(MOUTH_DARK_START_JAW_OPEN)).toBe(0);
  });

  it('is 1 at the full threshold and beyond', () => {
    expect(computeMouthDarkness(MOUTH_DARK_FULL_JAW_OPEN)).toBe(1);
    expect(computeMouthDarkness(1)).toBe(1);
  });

  it('increases monotonically', () => {
    const samples = Array.from({ length: 101 }, (_, i) => computeMouthDarkness(i / 100));
    samples.slice(1).forEach((value, i) => expect(value).toBeGreaterThanOrEqual(samples[i]!));
  });
});
