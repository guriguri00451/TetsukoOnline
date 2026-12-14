import { describe, expect, it } from 'vitest';
import { computeRms } from './audioLevel';

describe('computeRms', () => {
  it('returns 0 for an empty array', () => {
    expect(computeRms(new Float32Array([]))).toBe(0);
  });

  it('returns 0 for silence', () => {
    expect(computeRms(new Float32Array(128))).toBe(0);
  });

  it('returns the amplitude for a constant signal', () => {
    expect(computeRms(new Float32Array([0.5, 0.5, 0.5, 0.5]))).toBeCloseTo(0.5);
  });

  it('returns amplitude / sqrt(2) for a full sine cycle', () => {
    const samples = Float32Array.from({ length: 1000 }, (_, i) =>
      Math.sin((2 * Math.PI * i) / 1000),
    );
    expect(computeRms(samples)).toBeCloseTo(Math.SQRT1_2, 3);
  });
});
