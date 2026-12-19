import { describe, expect, it } from 'vitest';
import { FLOWER_COLORS, pickFlowerColors } from './flowerColors';

const sequence = (values: number[]) => {
  let index = 0;
  return () => {
    const value = values[index++ % values.length];
    if (value === undefined) throw new Error('sequence must not be empty');
    return value;
  };
};

describe('pickFlowerColors', () => {
  it('returns count colors', () => {
    expect(pickFlowerColors(Math.random, 5)).toHaveLength(5);
  });

  it('returns an empty array when count is 0', () => {
    expect(pickFlowerColors(Math.random, 0)).toEqual([]);
  });

  it('never places the same color next to each other, even when random is constant', () => {
    for (const fixed of [0, 0.5, 0.999999]) {
      const colors = pickFlowerColors(() => fixed, 50);
      colors.slice(1).forEach((color, index) => expect(color).not.toBe(colors[index]));
    }
  });

  it('returns the same result for the same random sequence', () => {
    const values = [0.1, 0.8, 0.35, 0.6, 0.99];
    expect(pickFlowerColors(sequence(values), 10)).toEqual(pickFlowerColors(sequence(values), 10));
  });

  it('returns only colors from the candidate list', () => {
    const colors = pickFlowerColors(Math.random, 100);
    expect(colors.every((color) => FLOWER_COLORS.includes(color))).toBe(true);
  });
});
