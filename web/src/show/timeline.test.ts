import { describe, expect, it } from 'vitest';
import { TOPIC_CHOICE_MS } from './topics';
import { SHOW_TIMELINE, totalDurationMs } from './timeline';

describe('SHOW_TIMELINE', () => {
  it('合計が 187000ms（3 分 7 秒）', () => {
    expect(totalDurationMs(SHOW_TIMELINE)).toBe(187_000);
  });

  it('お題トークの長さが 4 択の選択時間より長い', () => {
    const topic = SHOW_TIMELINE.find((segment) => segment.kind === 'topic');
    expect(topic?.durationMs).toBeGreaterThan(TOPIC_CHOICE_MS);
  });

  it('SPEC 6.1 の順序になっている', () => {
    expect(SHOW_TIMELINE.map((segment) => segment.kind)).toEqual([
      'countdown',
      'opening',
      'greeting',
      'topic',
      'closing',
      'ending',
    ]);
  });

  it('カウントダウン 7 秒・OP 33 秒・締め 20 秒・エンディング 10 秒・アイキャッチなし', () => {
    const durationOf = (kind: string) =>
      SHOW_TIMELINE.filter((segment) => segment.kind === kind).map((s) => s.durationMs);
    expect(durationOf('countdown')).toEqual([7_000]);
    expect(durationOf('opening')).toEqual([33_000]);
    expect(durationOf('closing')).toEqual([20_000]);
    expect(SHOW_TIMELINE.map((segment) => segment.kind)).not.toContain('eyecatch');
    expect(durationOf('ending')).toEqual([10_000]);
  });
});
