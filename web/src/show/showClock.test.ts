import { describe, expect, it } from 'vitest';
import { GuestShowClock, HostShowClock, segmentAt } from './showClock';
import { SHOW_TIMELINE } from './timeline';

describe('segmentAt', () => {
  it('0ms は最初のパート', () => {
    expect(segmentAt(SHOW_TIMELINE, 0)).toEqual({ index: 0, remainingMs: 25_000 });
  });

  it('24999ms は OP の残り 1ms', () => {
    expect(segmentAt(SHOW_TIMELINE, 24_999)).toEqual({ index: 0, remainingMs: 1 });
  });

  it('25000ms ちょうどは次のパート', () => {
    expect(segmentAt(SHOW_TIMELINE, 25_000)).toEqual({ index: 1, remainingMs: 35_000 });
  });

  it('299999ms は最後のパートの残り 1ms', () => {
    expect(segmentAt(SHOW_TIMELINE, 299_999)).toEqual({ index: 6, remainingMs: 1 });
  });

  it('300000ms は finished', () => {
    expect(segmentAt(SHOW_TIMELINE, 300_000)).toBe('finished');
  });
});

describe('HostShowClock', () => {
  it('開始直後の 1 回目は必ず返す', () => {
    const clock = new HostShowClock(1_000);
    expect(clock.tick(1_000)).toEqual({ index: 0, remainingMs: 25_000 });
  });

  it('同じパートの間は null を返す', () => {
    const clock = new HostShowClock(0);
    clock.tick(0);
    expect(clock.tick(10_000)).toBeNull();
  });

  it('パートが変わった tick で新しい値を返す', () => {
    const clock = new HostShowClock(0);
    clock.tick(0);
    expect(clock.tick(25_000)).toEqual({ index: 1, remainingMs: 35_000 });
  });

  it('finished は 1 回だけ返す', () => {
    const clock = new HostShowClock(0);
    clock.tick(299_999);
    expect(clock.tick(300_000)).toBe('finished');
    expect(clock.tick(301_000)).toBeNull();
  });

  it('倍率 10 だと実時間 2.5 秒で次のパートに進む', () => {
    const clock = new HostShowClock(0, SHOW_TIMELINE, 10);
    clock.tick(0);
    expect(clock.tick(2_500)).toEqual({ index: 1, remainingMs: 35_000 });
  });

  it('番組全体の残り時間が取れる', () => {
    const clock = new HostShowClock(0);
    expect(clock.totalRemainingMs(60_000)).toBe(240_000);
  });
});

describe('GuestShowClock', () => {
  it('受信前は null', () => {
    expect(new GuestShowClock().current(0)).toBeNull();
  });

  it('受信から時間が進むと残りが減る', () => {
    const clock = new GuestShowClock();
    clock.receive({ index: 1, remainingMs: 35_000 }, 1_000);
    expect(clock.current(11_000)).toEqual({ index: 1, remainingMs: 25_000 });
  });

  it('残りが 0 になっても次の受信まで同じパートで 0 のまま', () => {
    const clock = new GuestShowClock();
    clock.receive({ index: 1, remainingMs: 35_000 }, 0);
    expect(clock.current(40_000)).toEqual({ index: 1, remainingMs: 0 });
  });

  it('最後のパートが 0 になったら finished', () => {
    const clock = new GuestShowClock();
    clock.receive({ index: 6, remainingMs: 10_000 }, 0);
    expect(clock.current(10_000)).toBe('finished');
  });

  it('番組全体の残り時間が取れる', () => {
    const clock = new GuestShowClock();
    clock.receive({ index: 5, remainingMs: 70_000 }, 0);
    expect(clock.totalRemainingMs(10_000)).toBe(70_000);
  });
});
