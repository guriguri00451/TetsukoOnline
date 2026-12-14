import { describe, expect, it } from 'vitest';
import { EXPRESSION_SMOOTHING_ALPHA, LOST_EXPRESSION, stepExpression } from './expression';

describe('stepExpression', () => {
  it('moves each value toward its target by alpha', () => {
    const next = stepExpression(
      { jawOpen: 0, mouthPucker: 1, mouthSmile: 0.5 },
      { jawOpen: 1, mouthPucker: 0, mouthSmile: 0.5 },
      0.25,
    );
    expect(next.jawOpen).toBeCloseTo(0.25);
    expect(next.mouthPucker).toBeCloseTo(0.75);
    expect(next.mouthSmile).toBeCloseTo(0.5);
  });
  it('converges toward zero with the default alpha when the face is lost', () => {
    const next = stepExpression({ jawOpen: 1, mouthPucker: 1, mouthSmile: 1 }, LOST_EXPRESSION);
    expect(next.mouthSmile).toBeCloseTo(1 - EXPRESSION_SMOOTHING_ALPHA);
  });
});
