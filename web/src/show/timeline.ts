export type SegmentKind = 'opening' | 'greeting' | 'eyecatch' | 'topic' | 'closing' | 'ending';

export interface TimelineSegment {
  kind: SegmentKind;
  durationMs: number;
  label: string;
}

/** SPEC 6.1 の構成表。秒数の調整はこの配列だけで済ませる。 */
export const SHOW_TIMELINE: readonly TimelineSegment[] = [
  { kind: 'opening', durationMs: 25_000, label: 'オープニング' },
  { kind: 'greeting', durationMs: 35_000, label: 'ごあいさつ' },
  { kind: 'eyecatch', durationMs: 5_000, label: 'アイキャッチ' },
  { kind: 'topic', durationMs: 150_000, label: 'お題トーク' },
  { kind: 'eyecatch', durationMs: 5_000, label: 'アイキャッチ' },
  { kind: 'closing', durationMs: 70_000, label: '締め' },
  { kind: 'ending', durationMs: 10_000, label: 'エンディング' },
];

export function totalDurationMs(timeline: readonly TimelineSegment[]): number {
  return timeline.reduce((sum, segment) => sum + segment.durationMs, 0);
}
