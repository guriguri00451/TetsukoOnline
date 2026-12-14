import { describe, expect, it } from 'vitest';
import { SHOW_TIMELINE, totalDurationMs } from './timeline';

describe('SHOW_TIMELINE', () => {
  it('合計が 300000ms', () => {
    expect(totalDurationMs(SHOW_TIMELINE)).toBe(300_000);
  });

  it('SPEC 6.1 の順序になっている', () => {
    expect(SHOW_TIMELINE.map((segment) => segment.kind)).toEqual([
      'opening',
      'greeting',
      'eyecatch',
      'topic',
      'eyecatch',
      'closing',
      'ending',
    ]);
  });

  it('OP 25 秒・アイキャッチ 5 秒・エンディング 10 秒', () => {
    const durationOf = (kind: string) =>
      SHOW_TIMELINE.filter((segment) => segment.kind === kind).map((s) => s.durationMs);
    expect(durationOf('opening')).toEqual([25_000]);
    expect(durationOf('eyecatch')).toEqual([5_000, 5_000]);
    expect(durationOf('ending')).toEqual([10_000]);
  });
});
