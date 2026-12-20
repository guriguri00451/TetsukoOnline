import { describe, expect, it } from 'vitest';
import { COUNTDOWN_VOICE_LATE_TOLERANCE_MS, shouldPlayCountdownVoice } from './countdown';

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
