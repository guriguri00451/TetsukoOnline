import { describe, expect, it } from 'vitest';
import { canonicalFace } from './canonicalFace';

const VERTEX_COUNT = 468;

describe('canonicalFace', () => {
  it('頂点が 468 個で、各頂点が 3 成分を持つ', () => {
    expect(canonicalFace.positions).toHaveLength(VERTEX_COUNT);
    expect(canonicalFace.positions.every((position) => position.length === 3)).toBe(true);
  });

  it('UV が 468 個で、全て [0,1] に収まる', () => {
    const isInRange = canonicalFace.uvs.every(
      (uv) => uv.length === 2 && uv.every((value) => value >= 0 && value <= 1),
    );
    expect(canonicalFace.uvs).toHaveLength(VERTEX_COUNT);
    expect(isInRange).toBe(true);
  });

  it('indices の長さが 3 の倍数', () => {
    expect(canonicalFace.indices.length % 3).toBe(0);
  });

  it('indices が全て 0 以上 468 未満の整数', () => {
    const isValid = canonicalFace.indices.every(
      (index) => Number.isInteger(index) && index >= 0 && index < VERTEX_COUNT,
    );
    expect(isValid).toBe(true);
  });
});
