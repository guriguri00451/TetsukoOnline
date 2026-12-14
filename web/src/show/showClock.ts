import { SHOW_TIMELINE, totalDurationMs, type TimelineSegment } from './timeline';

export interface SegmentPosition {
  index: number;
  remainingMs: number;
}

export type SegmentState = SegmentPosition | 'finished';

/** 境界ちょうどは次のパートに入る扱い。 */
export function segmentAt(timeline: readonly TimelineSegment[], elapsedMs: number): SegmentState {
  let segmentStartMs = 0;
  for (let index = 0; index < timeline.length; index += 1) {
    const segmentEndMs = segmentStartMs + timeline[index].durationMs;
    if (elapsedMs < segmentEndMs) {
      return { index, remainingMs: segmentEndMs - elapsedMs };
    }
    segmentStartMs = segmentEndMs;
  }
  return 'finished';
}

export class HostShowClock {
  private readonly startMs: number;
  private lastIndex = -1;
  private hasReportedFinished = false;

  constructor(
    startMs: number,
    private readonly timeline: readonly TimelineSegment[] = SHOW_TIMELINE,
    // ?showSpeed 用。経過時間 = 実経過 × 倍率
    private readonly speed = 1,
  ) {
    this.startMs = startMs;
  }

  private elapsedMs(nowMs: number): number {
    return Math.max(0, (nowMs - this.startMs) * this.speed);
  }

  /** パートが変わったときだけ show:segment 相当の値を返す。終了は 1 回だけ 'finished'。 */
  tick(nowMs: number): SegmentPosition | 'finished' | null {
    const state = segmentAt(this.timeline, this.elapsedMs(nowMs));
    if (state === 'finished') {
      if (this.hasReportedFinished) return null;
      this.hasReportedFinished = true;
      return 'finished';
    }
    if (state.index === this.lastIndex) return null;
    this.lastIndex = state.index;
    return state;
  }

  /** 現在のパート位置（画面表示用）。 */
  current(nowMs: number): SegmentState {
    return segmentAt(this.timeline, this.elapsedMs(nowMs));
  }

  totalRemainingMs(nowMs: number): number {
    return Math.max(0, totalDurationMs(this.timeline) - this.elapsedMs(nowMs));
  }
}

export class GuestShowClock {
  private received: { index: number; remainingMs: number; receivedAtMs: number } | null = null;

  constructor(private readonly timeline: readonly TimelineSegment[] = SHOW_TIMELINE) {}

  receive(position: SegmentPosition, nowMs: number): void {
    this.received = { ...position, receivedAtMs: nowMs };
  }

  /** 残りが 0 でも、次の show:segment が来るまで同じパートのまま 0 を返す。 */
  current(nowMs: number): SegmentState | null {
    if (!this.received) return null;
    const { index, remainingMs, receivedAtMs } = this.received;
    const left = Math.max(0, remainingMs - (nowMs - receivedAtMs));
    if (left === 0 && index === this.timeline.length - 1) return 'finished';
    return { index, remainingMs: left };
  }

  totalRemainingMs(nowMs: number): number | null {
    const state = this.current(nowMs);
    if (state === null) return null;
    if (state === 'finished') return 0;
    const afterMs = this.timeline
      .slice(state.index + 1)
      .reduce((sum, segment) => sum + segment.durationMs, 0);
    return state.remainingMs + afterMs;
  }
}
