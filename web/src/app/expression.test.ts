import { describe, expect, it } from 'vitest';
import { MAX_FRAME_DT_MS, REFERENCE_FRAME_MS } from '../face/math';
import { EXPRESSION_SMOOTHING_ALPHA, LOST_EXPRESSION, stepExpression } from './expression';

describe('stepExpression', () => {
  it('moves each value toward its target by the base alpha at 60Hz', () => {
    const next = stepExpression(
      { jawOpen: 0, mouthPucker: 1, mouthSmile: 0.5 },
      { jawOpen: 1, mouthPucker: 0, mouthSmile: 0.5 },
      REFERENCE_FRAME_MS,
    );
    expect(next.jawOpen).toBeCloseTo(EXPRESSION_SMOOTHING_ALPHA);
    expect(next.mouthPucker).toBeCloseTo(1 - EXPRESSION_SMOOTHING_ALPHA);
    expect(next.mouthSmile).toBeCloseTo(0.5);
  });
  it('converges toward zero with the default alpha when the face is lost', () => {
    const next = stepExpression({ jawOpen: 1, mouthPucker: 1, mouthSmile: 1 }, LOST_EXPRESSION);
    expect(next.mouthSmile).toBeCloseTo(1 - EXPRESSION_SMOOTHING_ALPHA);
  });
  it('converges to about the same value after 200ms at 30/60/120Hz (tolerance 1e-9)', () => {
    const results = [30, 60, 120].map((hz) => {
      let current = { jawOpen: 0, mouthPucker: 0, mouthSmile: 0 };
      const target = { jawOpen: 1, mouthPucker: 1, mouthSmile: 1 };
      for (let i = 0; i < Math.round(0.2 * hz); i++) {
        current = stepExpression(current, target, 1000 / hz);
      }
      return current.jawOpen;
    });
    expect(Math.abs(results[0]! - results[1]!)).toBeLessThan(1e-9);
    expect(Math.abs(results[2]! - results[1]!)).toBeLessThan(1e-9);
  });
  it('treats dt above the limit as the limit', () => {
    const from = { jawOpen: 0, mouthPucker: 0, mouthSmile: 0 };
    const to = { jawOpen: 1, mouthPucker: 1, mouthSmile: 1 };
    expect(stepExpression(from, to, 10_000).jawOpen).toBe(
      stepExpression(from, to, MAX_FRAME_DT_MS).jawOpen,
    );
  });
});
