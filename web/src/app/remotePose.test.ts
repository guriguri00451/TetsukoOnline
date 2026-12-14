import { afterEach, describe, expect, it, vi } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import {
  DEFAULT_POSE_DELAY_MS,
  MAX_POSE_DELAY_MS,
  MIN_POSE_SEND_INTERVAL_MS,
  PoseDelayBuffer,
  createLostPoseSample,
  decodePose,
  encodePose,
  parsePoseDelay,
  shouldSendPose,
  type PoseSample,
} from './remotePose';

function makeSample(jawOpen: number): PoseSample {
  return {
    target: { neck: new Quaternion(), head: new Quaternion(), translation: new Vector3() },
    expression: { jawOpen, mouthPucker: 0, mouthSmile: 0 },
  };
}

describe('encodePose / decodePose', () => {
  it('decodePose restores the values passed to encodePose', () => {
    const target = {
      neck: new Quaternion(0.1, 0.2, 0.3, 0.9).normalize(),
      head: new Quaternion(-0.2, 0.1, 0, 0.9).normalize(),
      translation: new Vector3(0.01, -0.02, 0.03),
    };
    const expression = { jawOpen: 0.4, mouthPucker: 0.5, mouthSmile: 0.6 };

    const decoded = decodePose(encodePose(target, expression, 1234));

    expect(decoded).toEqual({ target, expression });
  });

  it('encodePose stores nowMs in sentAt', () => {
    const sample = makeSample(0);

    expect(encodePose(sample.target, sample.expression, 777).sentAt).toBe(777);
  });
});

describe('shouldSendPose', () => {
  it('sends the first pose when lastSentMs is null', () => {
    expect(shouldSendPose(null, 0)).toBe(true);
  });

  it('sends when exactly the minimum interval has passed', () => {
    expect(shouldSendPose(0, MIN_POSE_SEND_INTERVAL_MS)).toBe(true);
  });

  it('does not send when 1 ms short of the minimum interval', () => {
    expect(shouldSendPose(0, MIN_POSE_SEND_INTERVAL_MS - 1)).toBe(false);
  });
});

describe('PoseDelayBuffer', () => {
  it('returns null when empty', () => {
    expect(new PoseDelayBuffer(100).take(1000)).toBeNull();
  });

  it('returns null while the only sample is younger than the delay', () => {
    const buffer = new PoseDelayBuffer(100);
    buffer.push(makeSample(0.1), 1000);

    expect(buffer.take(1099)).toBeNull();
  });

  it('returns the sample received 100 ms ago, not newer ones', () => {
    const buffer = new PoseDelayBuffer(100);
    const old = makeSample(0.1);
    buffer.push(old, 1000);
    buffer.push(makeSample(0.9), 1090);

    expect(buffer.take(1100)).toBe(old);
  });

  it('returns the latest sample among those old enough', () => {
    const buffer = new PoseDelayBuffer(100);
    const latestEligible = makeSample(0.2);
    buffer.push(makeSample(0.1), 1000);
    buffer.push(latestEligible, 1050);
    buffer.push(makeSample(0.9), 1150);

    expect(buffer.take(1200)).toBe(latestEligible);
  });

  it('keeps returning the last eligible sample until a newer one becomes eligible', () => {
    const buffer = new PoseDelayBuffer(100);
    const first = makeSample(0.1);
    buffer.push(first, 1000);
    buffer.take(1100);

    expect(buffer.take(1110)).toBe(first);
  });

  it('discards samples older than the one returned', () => {
    const buffer = new PoseDelayBuffer(100);
    for (let index = 0; index < 1000; index += 1) buffer.push(makeSample(0), index);

    buffer.take(2000);

    expect((buffer as unknown as { samples: unknown[] }).samples).toHaveLength(1);
  });

  it('returns the newest sample immediately when delay is 0', () => {
    const buffer = new PoseDelayBuffer(0);
    const newest = makeSample(0.8);
    buffer.push(makeSample(0.1), 1000);
    buffer.push(newest, 1010);

    expect(buffer.take(1010)).toBe(newest);
  });
});

describe('createLostPoseSample', () => {
  it('returns the rest target with zero expression', () => {
    const lost = createLostPoseSample();

    expect(lost.target.neck.equals(new Quaternion())).toBe(true);
    expect(lost.target.head.equals(new Quaternion())).toBe(true);
    expect(lost.target.translation.equals(new Vector3())).toBe(true);
    expect(lost.expression).toEqual({ jawOpen: 0, mouthPucker: 0, mouthSmile: 0 });
  });
});

describe('parsePoseDelay', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns the default without warning when the param is absent', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(parsePoseDelay(null)).toBe(DEFAULT_POSE_DELAY_MS);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['0', 0],
    ['250', 250],
    [String(MAX_POSE_DELAY_MS), MAX_POSE_DELAY_MS],
  ])('accepts valid value %s', (raw, expected) => {
    expect(parsePoseDelay(raw)).toBe(expected);
  });

  it.each([
    ['NaN', 'NaN'],
    ['negative', '-1'],
    ['non-numeric string', 'abc'],
    ['empty string', ''],
    ['over the maximum', String(MAX_POSE_DELAY_MS + 1)],
    ['Infinity', 'Infinity'],
  ])('warns and falls back to the default for %s', (_label, raw) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(parsePoseDelay(raw)).toBe(DEFAULT_POSE_DELAY_MS);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
