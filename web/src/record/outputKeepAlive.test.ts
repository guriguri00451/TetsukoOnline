import { describe, expect, it, vi } from 'vitest';
import { KEEP_ALIVE_GAIN, startOutputKeepAlive } from './outputKeepAlive';

function setup() {
  const speaker = {};
  const oscillator = {
    frequency: { value: 0 },
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  const gain = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
  const audioContext = {
    destination: speaker,
    createOscillator: () => oscillator,
    createGain: () => gain,
  } as unknown as AudioContext;
  return { audioContext, speaker, oscillator, gain };
}

describe('startOutputKeepAlive', () => {
  it('聞こえない音量の信号をスピーカーへだけ流し始める', () => {
    const { audioContext, speaker, oscillator, gain } = setup();
    startOutputKeepAlive(audioContext);
    expect(gain.gain.value).toBe(KEEP_ALIVE_GAIN);
    expect(oscillator.connect).toHaveBeenCalledWith(gain);
    expect(gain.connect).toHaveBeenCalledWith(speaker);
    expect(oscillator.start).toHaveBeenCalledOnce();
  });

  it('戻り値で止めて切り離す', () => {
    const { audioContext, oscillator, gain } = setup();
    startOutputKeepAlive(audioContext)();
    expect(oscillator.stop).toHaveBeenCalledOnce();
    expect(gain.disconnect).toHaveBeenCalledOnce();
  });
});
