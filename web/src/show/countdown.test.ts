import { describe, expect, it } from 'vitest';
import {
  COUNTDOWN_VOICE_LATE_TOLERANCE_MS,
  HAND_FRAME_COUNT,
  handFrameAt,
  shouldPlayCountdownVoice,
} from './countdown';

describe('shouldPlayCountdownVoice', () => {
  it('0 秒で鳴らす', () => {
    expect(shouldPlayCountdownVoice(0, false)).toBe(true);
  });

  it('鳴らした後は二度鳴らさない', () => {
    expect(shouldPlayCountdownVoice(100, true)).toBe(false);
  });

  it('遅れすぎたら鳴らさない（スキップ・接続直後の取りこぼし防止）', () => {
    expect(shouldPlayCountdownVoice(COUNTDOWN_VOICE_LATE_TOLERANCE_MS + 1, false)).toBe(false);
  });

  it('許容内の遅れなら鳴らす', () => {
    expect(shouldPlayCountdownVoice(COUNTDOWN_VOICE_LATE_TOLERANCE_MS, false)).toBe(true);
  });
});

describe('handFrameAt', () => {
  it('手が入る前（5 秒まで）は出さない', () => {
    expect(handFrameAt(4_999)).toBeNull();
  });

  it('入り始めは最初のコマ', () => {
    expect(handFrameAt(5_000)).toBe(0);
  });

  it('キューで止まっている間は止めのコマを行き来する', () => {
    const frames = new Set([5_500, 5_600, 5_700, 5_800].map(handFrameAt));
    expect(frames).toEqual(new Set([3, 4]));
  });

  it('振り抜きの最後は最後のコマ', () => {
    expect(handFrameAt(6_999)).toBe(HAND_FRAME_COUNT - 1);
  });

  it('7 秒（OP 開始）で手は消える', () => {
    expect(handFrameAt(7_000)).toBeNull();
  });

  it('1 秒間に切り替わるのは 12 回まで（コマ撮り）', () => {
    const frames: (number | null)[] = [];
    for (let ms = 5_500; ms < 6_500; ms += 4) frames.push(handFrameAt(ms));
    const changeCount = frames.filter((frame, i) => i > 0 && frame !== frames[i - 1]).length;
    expect(changeCount).toBeLessThanOrEqual(12);
  });

  it('コマ番号は範囲内', () => {
    for (let ms = 5_000; ms < 7_000; ms += 10) {
      const frame = handFrameAt(ms);
      expect(frame).toBeGreaterThanOrEqual(0);
      expect(frame).toBeLessThan(HAND_FRAME_COUNT);
    }
  });
});
