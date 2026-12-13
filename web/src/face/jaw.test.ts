import { describe, expect, it } from 'vitest';
import { canonicalFace } from './canonicalFace';
import { computeJawWeights, extractJawOpen } from './jaw';

const UPPER_OUTER_LIP_INDEX = 0;
const CHIN_TIP_INDEX = 152;
const NOSE_TIP_INDEX = 1;
const LEFT_MOUTH_CORNER_INDEX = 61;
const RIGHT_MOUTH_CORNER_INDEX = 291;

describe('extractJawOpen', () => {
  it('returns the jawOpen score among other categories', () => {
    const categories = [
      { categoryName: 'browDownLeft', score: 0.9 },
      { categoryName: 'jawOpen', score: 0.42 },
    ];
    expect(extractJawOpen(categories)).toBe(0.42);
  });
  it('throws naming jawOpen when it is missing', () => {
    expect(() => extractJawOpen([{ categoryName: 'jawLeft', score: 0.1 }])).toThrow(
      /jawOpen.*jawLeft/,
    );
  });
  it('throws when categories are undefined', () => {
    expect(() => extractJawOpen(undefined)).toThrow(/jawOpen/);
  });
});

describe('computeJawWeights', () => {
  const weights = computeJawWeights(canonicalFace.positions);

  it('returns one weight per vertex, all within [0, 1]', () => {
    expect(weights).toHaveLength(canonicalFace.positions.length);
    expect(weights.every((weight) => weight >= 0 && weight <= 1)).toBe(true);
  });
  it('gives 0 to the upper lip and nose', () => {
    expect(weights[UPPER_OUTER_LIP_INDEX]).toBe(0);
    expect(weights[NOSE_TIP_INDEX]).toBe(0);
  });
  it('gives 1 to the chin tip', () => {
    expect(weights[CHIN_TIP_INDEX]).toBe(1);
  });
  it('gives the same weight to both mouth corners', () => {
    expect(weights[LEFT_MOUTH_CORNER_INDEX]).toBeCloseTo(weights[RIGHT_MOUTH_CORNER_INDEX]!);
  });
  it('is symmetric when the face is mirrored in x', () => {
    const mirrored = canonicalFace.positions.map(([x, y, z]) => [-x, y, z] as const);
    expect(computeJawWeights(mirrored)).toEqual(weights);
  });
});
