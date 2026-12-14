import { describe, expect, it } from 'vitest';
import {
  ICE_CANDIDATE_MAX_LENGTH,
  ICE_SERVERS_MAX_COUNT,
  MESSAGE_MAX_LENGTH,
  SDP_MAX_LENGTH,
  parseClientMessage,
  parsePeerMessage,
  parseServerMessage,
} from './protocol';

const json = (value: unknown): string => JSON.stringify(value);

const validPose = {
  type: 'pose',
  neck: [0, 0, 0, 1],
  head: [0, 0, 0, 1],
  translation: [0, 0, 0],
  jawOpen: 0.5,
  mouthPucker: 0,
  mouthSmile: 1,
  sentAt: 1234,
};

describe('parseClientMessage', () => {
  it('accepts join with a valid room', () => {
    expect(parseClientMessage(json({ type: 'join', room: 'tetsuko-1' }))).toEqual({
      ok: true,
      message: { type: 'join', room: 'tetsuko-1' },
    });
  });

  it('accepts signal with an sdp payload', () => {
    expect(parseClientMessage(json({ type: 'signal', payload: { sdp: 'v=0' } })).ok).toBe(true);
  });

  it('accepts signal with a candidate payload', () => {
    expect(
      parseClientMessage(json({ type: 'signal', payload: { candidate: 'candidate:1' } })).ok,
    ).toBe(true);
  });

  it.each([
    ['1 char', 'a', true],
    ['32 chars', 'a'.repeat(32), true],
    ['33 chars', 'a'.repeat(33), false],
    ['empty', '', false],
    ['uppercase', 'Room', false],
    ['underscore', 'my_room', false],
    ['slash', 'a/b', false],
    ['space', 'a b', false],
  ])('join room boundary: %s -> ok=%s', (_label, room, expected) => {
    expect(parseClientMessage(json({ type: 'join', room })).ok).toBe(expected);
  });

  it.each([
    ['unknown type', { type: 'nope' }],
    ['missing type', { room: 'a' }],
    ['join without room', { type: 'join' }],
    ['join with numeric room', { type: 'join', room: 1 }],
    ['signal without payload', { type: 'signal' }],
    ['signal with empty payload', { type: 'signal', payload: {} }],
    [
      'signal with both sdp and candidate',
      { type: 'signal', payload: { sdp: 'a', candidate: 'b' } },
    ],
    ['server-only type', { type: 'peer-left' }],
    ['null', null],
    ['array', []],
  ])('rejects %s', (_label, value) => {
    expect(parseClientMessage(json(value)).ok).toBe(false);
  });

  it('accepts sdp at the length limit', () => {
    const payload = { sdp: 'a'.repeat(SDP_MAX_LENGTH) };
    expect(parseClientMessage(json({ type: 'signal', payload })).ok).toBe(true);
  });

  it('rejects sdp over the length limit', () => {
    const payload = { sdp: 'a'.repeat(SDP_MAX_LENGTH + 1) };
    expect(parseClientMessage(json({ type: 'signal', payload })).ok).toBe(false);
  });

  it('rejects candidate over the length limit', () => {
    const payload = { candidate: 'a'.repeat(ICE_CANDIDATE_MAX_LENGTH + 1) };
    expect(parseClientMessage(json({ type: 'signal', payload })).ok).toBe(false);
  });

  it('rejects a message over the total size limit without parsing it', () => {
    const result = parseClientMessage('x'.repeat(MESSAGE_MAX_LENGTH + 1));
    expect(result).toEqual({ ok: false, reason: 'message is too long' });
  });

  it('rejects non-JSON text with a reason and does not throw', () => {
    expect(parseClientMessage('not json')).toEqual({
      ok: false,
      reason: 'message is not valid JSON',
    });
  });

  it('rejects non-string input such as binary frames', () => {
    expect(parseClientMessage(new ArrayBuffer(4)).ok).toBe(false);
  });

  it('reports the failing field in the reason', () => {
    const result = parseClientMessage(json({ type: 'join', room: 'BAD' }));
    expect(result.ok === false && result.reason).toContain('room');
  });
});

describe('parseServerMessage', () => {
  it.each([
    { type: 'joined', role: 'host' },
    { type: 'joined', role: 'guest' },
    { type: 'peer-joined' },
    { type: 'peer-left' },
    { type: 'signal', payload: { sdp: 'v=0' } },
    { type: 'error', code: 'room-full' },
    { type: 'error', code: 'invalid-message' },
  ])('accepts %j', (value) => {
    expect(parseServerMessage(json(value)).ok).toBe(true);
  });

  it.each([
    { type: 'joined', role: 'admin' },
    { type: 'joined' },
    { type: 'error', code: 'boom' },
    { type: 'error' },
    { type: 'join', room: 'a' },
    { type: 'unknown' },
  ])('rejects %j', (value) => {
    expect(parseServerMessage(json(value)).ok).toBe(false);
  });

  it('rejects non-JSON text', () => {
    expect(parseServerMessage('{').ok).toBe(false);
  });
});

describe('parsePeerMessage', () => {
  it('accepts a valid pose', () => {
    expect(parsePeerMessage(json(validPose))).toEqual({ ok: true, message: validPose });
  });

  it('accepts face:lost', () => {
    expect(parsePeerMessage(json({ type: 'face:lost', sentAt: 10 })).ok).toBe(true);
  });

  it.each([
    ['0', 0, true],
    ['1', 1, true],
    ['1.0001', 1.0001, false],
    ['-0.0001', -0.0001, false],
  ])('jawOpen boundary %s -> ok=%s', (_label, jawOpen, expected) => {
    expect(parsePeerMessage(json({ ...validPose, jawOpen })).ok).toBe(expected);
  });

  it.each(['mouthPucker', 'mouthSmile'])('rejects out-of-range %s', (key) => {
    expect(parsePeerMessage(json({ ...validPose, [key]: 2 })).ok).toBe(false);
  });

  it.each([
    ['NaN', 'NaN'],
    ['Infinity', 'Infinity'],
    ['-Infinity', '-Infinity'],
  ])('rejects %s in a quaternion (raw JSON token)', (_label, token) => {
    // JSON.stringify は NaN/Infinity を null にするため、生の文字列で渡す
    const raw = json(validPose).replace('"neck":[0,0,0,1]', `"neck":[${token},0,0,1]`);
    expect(parsePeerMessage(raw).ok).toBe(false);
  });

  it('rejects a numeric value overflowing to Infinity', () => {
    const raw = json(validPose).replace('"translation":[0,0,0]', '"translation":[1e999,0,0]');
    expect(parsePeerMessage(raw).ok).toBe(false);
  });

  it('rejects null in place of a number', () => {
    expect(parsePeerMessage(json({ ...validPose, head: [null, 0, 0, 1] })).ok).toBe(false);
  });

  it.each([
    ['quaternion with 3 elements', { neck: [0, 0, 1] }],
    ['translation with 4 elements', { translation: [0, 0, 0, 0] }],
    ['string sentAt', { sentAt: 'now' }],
  ])('rejects %s', (_label, override) => {
    expect(parsePeerMessage(json({ ...validPose, ...override })).ok).toBe(false);
  });

  it('rejects pose with a missing field', () => {
    const withoutJaw: Partial<typeof validPose> = { ...validPose };
    delete withoutJaw.jawOpen;
    expect(parsePeerMessage(json(withoutJaw)).ok).toBe(false);
  });

  it('rejects face:lost without sentAt', () => {
    expect(parsePeerMessage(json({ type: 'face:lost' })).ok).toBe(false);
  });

  it('rejects unknown type', () => {
    expect(parsePeerMessage(json({ type: 'blink', sentAt: 1 })).ok).toBe(false);
  });

  it('rejects non-JSON text', () => {
    expect(parsePeerMessage('pose').ok).toBe(false);
  });
});

describe('matching messages', () => {
  const matched = {
    type: 'matched',
    role: 'host',
    isRecordingAllowed: true,
    iceServers: [
      { urls: 'stun:stun.example.com:3478' },
      { urls: ['turn:turn.example.com:3478'], username: 'u', credential: 'c' },
    ],
  };

  it('accepts queue with each preference', () => {
    for (const preference of ['host', 'guest', 'any']) {
      expect(parseClientMessage(json({ type: 'queue', preference, isRecordingOk: false })).ok).toBe(
        true,
      );
    }
  });

  it('accepts leave', () => {
    expect(parseClientMessage(json({ type: 'leave' })).ok).toBe(true);
  });

  it('rejects queue with an unknown preference', () => {
    expect(
      parseClientMessage(json({ type: 'queue', preference: 'x', isRecordingOk: true })).ok,
    ).toBe(false);
  });

  it('rejects queue without isRecordingOk', () => {
    expect(parseClientMessage(json({ type: 'queue', preference: 'any' })).ok).toBe(false);
  });

  it('rejects queue with an unknown field such as a profile', () => {
    expect(
      parseClientMessage(
        json({ type: 'queue', preference: 'any', isRecordingOk: true, profile: {} }),
      ).ok,
    ).toBe(false);
  });

  it('accepts queued and matched', () => {
    expect(parseServerMessage(json({ type: 'queued' })).ok).toBe(true);
    expect(parseServerMessage(json(matched)).ok).toBe(true);
  });

  it('rejects matched with more iceServers than the limit', () => {
    const iceServers = Array.from({ length: ICE_SERVERS_MAX_COUNT + 1 }, () => ({
      urls: 'stun:a',
    }));
    expect(parseServerMessage(json({ ...matched, iceServers })).ok).toBe(false);
  });

  it('rejects matched with empty urls', () => {
    expect(parseServerMessage(json({ ...matched, iceServers: [{ urls: [] }] })).ok).toBe(false);
    expect(parseServerMessage(json({ ...matched, iceServers: [{ urls: '' }] })).ok).toBe(false);
  });

  it('rejects matched with an unknown field', () => {
    expect(parseServerMessage(json({ ...matched, profile: {} })).ok).toBe(false);
    expect(
      parseServerMessage(json({ ...matched, iceServers: [{ urls: 'stun:a', extra: 1 }] })).ok,
    ).toBe(false);
  });

  it('rejects matched without isRecordingAllowed', () => {
    const rest: Record<string, unknown> = { ...matched };
    delete rest.isRecordingAllowed;
    expect(parseServerMessage(json(rest)).ok).toBe(false);
  });
});
