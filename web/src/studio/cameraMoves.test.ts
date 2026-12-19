import { describe, expect, it } from 'vitest';
import {
  DOLLY_IN_DURATION_MS,
  DOLLY_IN_TRAVEL_M,
  HANDHELD_POSITION_AMPLITUDE_M,
  HANDHELD_ROTATION_AMPLITUDE_RAD,
  PAN_DURATION_MS,
  PAN_MAX_BLEND,
  dollyInTravelM,
  handheldOffset,
  panBlend,
  resolveMove,
} from './cameraMoves';

describe('dollyInTravelM', () => {
  it('starts at 0', () => expect(dollyInTravelM(0)).toBe(0));
  it('is partway at the midpoint', () =>
    expect(dollyInTravelM(DOLLY_IN_DURATION_MS / 2)).toBeCloseTo(DOLLY_IN_TRAVEL_M / 2));
  it('stops at the full travel after the duration', () =>
    expect(dollyInTravelM(DOLLY_IN_DURATION_MS * 10)).toBe(DOLLY_IN_TRAVEL_M));
  it('never goes negative for negative elapsed time', () => expect(dollyInTravelM(-100)).toBe(0));
});

describe('panBlend', () => {
  it('starts at 0', () => expect(panBlend(0)).toBe(0));
  it('is partway at the midpoint', () =>
    expect(panBlend(PAN_DURATION_MS / 2)).toBeCloseTo(PAN_MAX_BLEND / 2));
  it('holds the max blend after the duration', () =>
    expect(panBlend(PAN_DURATION_MS * 10)).toBe(PAN_MAX_BLEND));
});

describe('handheldOffset', () => {
  it('has no shake at t=0 so setCameraCut matches the node pose', () => {
    expect(handheldOffset(0)).toEqual({ x: 0, y: 0, yawRad: 0, pitchRad: 0 });
  });

  it('stays within the amplitude over a minute', () => {
    for (let ms = 0; ms < 60_000; ms += 37) {
      const offset = handheldOffset(ms);
      expect(Math.abs(offset.x)).toBeLessThanOrEqual(HANDHELD_POSITION_AMPLITUDE_M);
      expect(Math.abs(offset.y)).toBeLessThanOrEqual(HANDHELD_POSITION_AMPLITUDE_M);
      expect(Math.abs(offset.yawRad)).toBeLessThanOrEqual(HANDHELD_ROTATION_AMPLITUDE_RAD);
      expect(Math.abs(offset.pitchRad)).toBeLessThanOrEqual(HANDHELD_ROTATION_AMPLITUDE_RAD);
    }
  });

  it('actually moves', () => {
    expect(handheldOffset(1000).x).not.toBe(0);
  });
});

describe('resolveMove', () => {
  it.each([
    ['host', 'dolly-in', 'dolly-in'],
    ['guest', 'dolly-in', 'dolly-in'],
    ['wide', 'dolly-in', 'none'],
    ['wide', 'handheld', 'handheld'],
    ['wide', 'pan-host', 'pan-host'],
    ['wide', 'pan-guest', 'pan-guest'],
    ['host', 'handheld', 'none'],
    ['guest', 'pan-host', 'none'],
    ['wide', 'none', 'none'],
  ] as const)('%s + %s -> %s', (cut, move, expected) => {
    expect(resolveMove(cut, move)).toBe(expected);
  });
});
