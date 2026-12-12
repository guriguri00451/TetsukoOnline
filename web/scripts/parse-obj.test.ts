import { describe, expect, it } from 'vitest';
import { parseObj } from './parse-obj.ts';

describe('parseObj', () => {
  it('頂点と UV のインデックスが別でも、頂点単位に UV を揃える', () => {
    const obj = [
      'v 0 0 0',
      'v 1 0 0',
      'v 0 1 0',
      'vt 0.5 0.5',
      'vt 0.1 0.2',
      'vt 0.3 0.4',
      'f 1/3 2/1 3/2',
    ].join('\n');
    const result = parseObj(obj);
    expect(result.uvs).toEqual([
      [0.3, 0.4],
      [0.5, 0.5],
      [0.1, 0.2],
    ]);
  });

  it('同じ頂点に異なる UV が付くとエラーにする', () => {
    const obj = [
      'v 0 0 0',
      'v 1 0 0',
      'v 0 1 0',
      'vt 0 0',
      'vt 1 1',
      'f 1/1 2/1 3/1',
      'f 1/2 2/1 3/1',
    ].join('\n');
    expect(() => parseObj(obj)).toThrow(/複数の UV/);
  });
});
