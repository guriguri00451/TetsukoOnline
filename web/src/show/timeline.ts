export type SegmentKind = 'countdown' | 'opening' | 'greeting' | 'topic' | 'closing' | 'ending';

export interface TimelineSegment {
  kind: SegmentKind;
  durationMs: number;
  label: string;
}

/** SPEC 6.1 の構成表（合計 3 分 7 秒）。秒数の調整はこの配列だけで済ませる。 */
export const SHOW_TIMELINE: readonly TimelineSegment[] = [
  // 秒読みとキュー出し。声・手のタイミングは countdown.ts
  { kind: 'countdown', durationMs: 7_000, label: 'カウントダウン' },
  { kind: 'opening', durationMs: 33_000, label: 'オープニング' },
  { kind: 'greeting', durationMs: 27_000, label: 'ごあいさつ' },
  // 冒頭の TOPIC_CHOICE_MS（topics.ts）は 4 択を選ぶ時間で、残りがトーク
  { kind: 'topic', durationMs: 90_000, label: 'お題トーク' },
  { kind: 'closing', durationMs: 20_000, label: '締め' },
  { kind: 'ending', durationMs: 10_000, label: 'エンディング' },
];

export function totalDurationMs(timeline: readonly TimelineSegment[]): number {
  return timeline.reduce((sum, segment) => sum + segment.durationMs, 0);
}
