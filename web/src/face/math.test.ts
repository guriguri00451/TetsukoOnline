import { describe, expect, it } from 'vitest';
import { MAX_FRAME_DT_MS, REFERENCE_FRAME_MS, frameAlpha, smoothstep } from './math';

describe('smoothstep', () => {
  it('returns 0 at or below edge0', () => {
    expect(smoothstep(1, 3, 0)).toBe(0);
  });
  it('returns 1 at or above edge1', () => {
    expect(smoothstep(1, 3, 5)).toBe(1);
  });
  it('returns 0.5 at the midpoint', () => {
    expect(smoothstep(0, 2, 1)).toBe(0.5);
  });
});

describe('frameAlpha', () => {
  it('equals baseAlpha at 60Hz', () => {
    expect(frameAlpha(0.35, REFERENCE_FRAME_MS)).toBeCloseTo(0.35, 12);
  });
  it('returns 0 when dt is 0', () => {
    expect(frameAlpha(0.35, 0)).toBe(0);
  });
  it('clamps dt above the upper limit', () => {
    expect(frameAlpha(0.35, 10_000)).toBe(frameAlpha(0.35, MAX_FRAME_DT_MS));
  });
  it('treats negative dt as 0', () => {
    expect(frameAlpha(0.35, -5)).toBe(0);
  });
});
