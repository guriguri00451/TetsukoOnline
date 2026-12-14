import { describe, expect, it } from 'vitest';
import { canonicalFace } from './canonicalFace';
import { computePuckerWeights, computeSmileWeights, extractExpression } from './expression';

const NOSE_TIP_INDEX = 1;
const LEFT_EYE_CORNER_INDEX = 33;
const RIGHT_EYE_CORNER_INDEX = 263;
const FOREHEAD_INDEX = 10;
const UPPER_INNER_LIP_INDEX = 13;
const LOWER_INNER_LIP_INDEX = 14;
const LEFT_MOUTH_CORNER_INDEX = 61;
const RIGHT_MOUTH_CORNER_INDEX = 291;

describe('extractExpression', () => {
  const categories = [
    { categoryName: 'browDownLeft', score: 0.9 },
    { categoryName: 'jawOpen', score: 0.42 },
    { categoryName: 'mouthPucker', score: 0.3 },
    { categoryName: 'mouthSmileLeft', score: 0.2 },
    { categoryName: 'mouthSmileRight', score: 0.6 },
  ];
  it('returns the three values and averages the left and right smile', () => {
    const expression = extractExpression(categories);
    expect(expression.jawOpen).toBe(0.42);
    expect(expression.mouthPucker).toBe(0.3);
    expect(expression.mouthSmile).toBeCloseTo(0.4);
  });
  it('throws naming the missing blendshape and the categories received', () => {
    const withoutPucker = categories.filter((category) => category.categoryName !== 'mouthPucker');
    expect(() => extractExpression(withoutPucker)).toThrow(/mouthPucker.*jawOpen/);
  });
  it('throws when categories are undefined', () => {
    expect(() => extractExpression(undefined)).toThrow(/jawOpen/);
  });
});

describe('computePuckerWeights', () => {
  const weights = computePuckerWeights(canonicalFace.positions);
  it('returns one weight per vertex, all within [0, 1]', () => {
    expect(weights).toHaveLength(canonicalFace.positions.length);
    expect(weights.every((weight) => weight >= 0 && weight <= 1)).toBe(true);
  });
  it('is largest around the mouth center', () => {
    const max = Math.max(...weights);
    expect(weights[UPPER_INNER_LIP_INDEX]!).toBeGreaterThan(0.95);
    expect(weights[LOWER_INNER_LIP_INDEX]!).toBeGreaterThan(0.95);
    expect(max).toBeLessThanOrEqual(1);
  });
  it('is 0 at the nose tip, eyes and forehead', () => {
    [NOSE_TIP_INDEX, LEFT_EYE_CORNER_INDEX, RIGHT_EYE_CORNER_INDEX, FOREHEAD_INDEX].forEach(
      (index) => expect(weights[index]).toBe(0),
    );
  });
  it('is symmetric when the face is mirrored in x', () => {
    const mirrored = canonicalFace.positions.map(([x, y, z]) => [-x, y, z] as const);
    expect(computePuckerWeights(mirrored)).toEqual(weights);
  });
});

describe('computeSmileWeights', () => {
  const weights = computeSmileWeights(canonicalFace.positions);
  it('returns one weight per vertex, all within [0, 1]', () => {
    expect(weights).toHaveLength(canonicalFace.positions.length);
    expect(weights.every((weight) => weight >= 0 && weight <= 1)).toBe(true);
  });
  it('is 1 at both mouth corners', () => {
    expect(weights[LEFT_MOUTH_CORNER_INDEX]).toBe(1);
    expect(weights[RIGHT_MOUTH_CORNER_INDEX]).toBe(1);
  });
  it('is 0 at the inner lip center and the nose tip', () => {
    [UPPER_INNER_LIP_INDEX, LOWER_INNER_LIP_INDEX, NOSE_TIP_INDEX].forEach((index) =>
      expect(weights[index]).toBe(0),
    );
  });
  it('is symmetric when the face is mirrored in x', () => {
    const mirrored = canonicalFace.positions.map(([x, y, z]) => [-x, y, z] as const);
    expect(computeSmileWeights(mirrored)).toEqual(weights);
  });
});
