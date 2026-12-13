import { describe, expect, it } from 'vitest';
import { JAW_SMOOTHING_ALPHA, stepJawOpen } from './jawOpen';

describe('stepJawOpen', () => {
  it('moves current toward target by alpha', () => {
    expect(stepJawOpen(0, 1, 0.25)).toBeCloseTo(0.25);
  });
  it('stays put when current equals target', () => {
    expect(stepJawOpen(0.4, 0.4)).toBeCloseTo(0.4);
  });
  it('uses the default alpha and converges to zero when the face is lost', () => {
    expect(stepJawOpen(1, 0)).toBeCloseTo(1 - JAW_SMOOTHING_ALPHA);
  });
});
