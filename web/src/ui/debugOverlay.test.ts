import { describe, expect, it } from 'vitest';
import {
  extractCallStats,
  formatCallDebugText,
  FpsCounter,
  formatDebugText,
  shouldShowDebug,
} from './debugOverlay';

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
  it('番組の進行中は今のパートとカットを出す', () => {
    const text = formatDebugText({
      inferenceFps: 0,
      renderFps: 0,
      yawDeg: null,
      pitchDeg: null,
      jawOpen: 0,
      mouthPucker: 0,
      mouthSmile: 0,
      jawDropCm: 0,
      status: 'LOST',
      isMirrored: false,
      show: { segmentLabel: 'お題トーク', cut: 'host' },
    });
    expect(text).toContain('show: お題トーク  cut: host');
  });
});

describe('formatDebugText record', () => {
  it('shows the consent stage and whether recording', () => {
    const text = formatDebugText({
      inferenceFps: 0,
      renderFps: 0,
      yawDeg: null,
      pitchDeg: null,
      jawOpen: 0,
      mouthPucker: 0,
      mouthSmile: 0,
      jawDropCm: 0,
      status: 'LOST',
      isMirrored: false,
      record: { consentStage: 'asking', isRecording: false },
    });
    expect(text).toContain('rec: consent=asking  recording=OFF');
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

describe('extractCallStats', () => {
  it('reads rtt from the nominated succeeded pair and per-frame jitter buffer delay', () => {
    const stats = extractCallStats([
      { type: 'candidate-pair', state: 'failed', nominated: false, currentRoundTripTime: 9 },
      { type: 'candidate-pair', state: 'succeeded', nominated: true, currentRoundTripTime: 0.025 },
      {
        type: 'inbound-rtp',
        kind: 'video',
        jitterBufferDelay: 3,
        jitterBufferEmittedCount: 30,
      },
    ]);
    expect(stats).toEqual({ roundTripTimeMs: 25, jitterBufferDelayMs: 100 });
  });
  it('returns nulls when there is no usable stats yet', () => {
    const stats = extractCallStats([
      { type: 'inbound-rtp', kind: 'video', jitterBufferDelay: 0, jitterBufferEmittedCount: 0 },
      { type: 'inbound-rtp', kind: 'audio', jitterBufferDelay: 1, jitterBufferEmittedCount: 10 },
    ]);
    expect(stats).toEqual({ roundTripTimeMs: null, jitterBufferDelayMs: null });
  });
});

describe('formatCallDebugText', () => {
  it('formats role, connection state and latencies', () => {
    const text = formatCallDebugText({
      isInCall: true,
      role: 'host',
      connectionState: 'connected',
      roundTripTimeMs: 24.6,
      jitterBufferDelayMs: null,
    });
    expect(text).toBe('state: 通話中\nrole: host  conn: connected\nrtt: 25ms  jitterBuffer: -');
  });
});

describe('shouldShowDebug', () => {
  it('shows in DEV without a query', () => {
    expect(shouldShowDebug(true, '')).toBe(true);
  });
  it('shows in DEV with ?debug=1', () => {
    expect(shouldShowDebug(true, '?debug=1')).toBe(true);
  });
  it('hides in production without a query', () => {
    expect(shouldShowDebug(false, '')).toBe(false);
  });
  it('shows in production with ?debug=1', () => {
    expect(shouldShowDebug(false, '?debug=1')).toBe(true);
  });
  it('hides in production with ?debug=10', () => {
    expect(shouldShowDebug(false, '?debug=10')).toBe(false);
  });
  it('hides in production with an unrelated query', () => {
    expect(shouldShowDebug(false, '?foo=1')).toBe(false);
  });
});
