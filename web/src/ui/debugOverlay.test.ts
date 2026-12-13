import { describe, expect, it } from 'vitest';
import { FpsCounter, formatDebugText } from './debugOverlay';

describe('formatDebugText', () => {
  it('formats a tracking state with angles and mirror off', () => {
    const text = formatDebugText({
      inferenceFps: 29.96,
      renderFps: 60,
      yawDeg: 12.34,
      pitchDeg: -5,
      jawOpen: 0.456,
      mouthPucker: 0.123,
      mouthSmile: 0.789,
      jawDropCm: 1.368,
      status: 'TRACKING',
      isMirrored: false,
    });
    expect(text).toBe(
      'inference fps: 30.0\nrender fps: 60.0\nyaw: 12.3°  pitch: -5.0°\njawOpen: 0.46  jawDrop: 1.37cm\npucker: 0.12  smile: 0.79\nface: TRACKING\nmirror: OFF (M)',
    );
  });
  it('shows dashes for angles and the skipped label when facing sideways', () => {
    const text = formatDebugText({
      inferenceFps: 0,
      renderFps: 0,
      yawDeg: null,
      pitchDeg: null,
      jawOpen: 0,
      mouthPucker: 0,
      mouthSmile: 0,
      jawDropCm: 0,
      status: 'SKIPPED',
      isMirrored: true,
    });
    expect(text).toContain('yaw: -  pitch: -');
    expect(text).toContain('face: SKIPPED(横向きすぎ)');
    expect(text).toContain('mirror: ON');
  });
});

describe('FpsCounter', () => {
  it('reports 0 before a full window has elapsed', () => {
    const counter = new FpsCounter();
    counter.tick(0);
    counter.tick(500);
    expect(counter.fps).toBe(0);
  });
  it('computes fps once the window elapses', () => {
    const counter = new FpsCounter();
    for (let t = 0; t <= 1000; t += 100) counter.tick(t);
    expect(counter.fps).toBeCloseTo(11, 5);
  });
});
