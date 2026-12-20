import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GUEST_LOOK,
  GUEST_INTRO_MAX_LENGTH,
  GUEST_INTRO_MIN_LENGTH,
  GUEST_NAME_MAX_LENGTH,
  GUEST_TITLE_MAX_LENGTH,
  GUEST_TITLE_MIN_LENGTH,
  ICE_CANDIDATE_MAX_LENGTH,
  ICE_SERVERS_MAX_COUNT,
  MESSAGE_MAX_LENGTH,
  SDP_MAX_LENGTH,
  peerMessageSchema,
  parseClientMessage,
  LIVE_CAPTION_MAX_LENGTH,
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
  it('accepts signal with an sdp payload', () => {
    expect(parseClientMessage(json({ type: 'signal', payload: { sdp: 'v=0' } })).ok).toBe(true);
  });

  it('accepts signal with a candidate payload', () => {
    expect(
      parseClientMessage(json({ type: 'signal', payload: { candidate: 'candidate:1' } })).ok,
    ).toBe(true);
  });

  it.each([['join', { type: 'join', room: 'tetsuko-1' }]])(
    'rejects removed %s message',
    (_l, value) => {
      expect(parseClientMessage(json(value)).ok).toBe(false);
    },
  );

  it.each([
    ['unknown type', { type: 'nope' }],
    ['missing type', { room: 'a' }],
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
    const result = parseClientMessage(json({ type: 'queue', role: 'x' }));
    expect(result.ok === false && result.reason).toContain('role');
  });
});

describe('parseServerMessage', () => {
  it.each([
    { type: 'peer-left' },
    { type: 'signal', payload: { sdp: 'v=0' } },
    { type: 'error', code: 'invalid-message' },
  ])('accepts %j', (value) => {
    expect(parseServerMessage(json(value)).ok).toBe(true);
  });

  it.each([
    { type: 'joined', role: 'host' },
    { type: 'peer-joined' },
    { type: 'error', code: 'room-full' },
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

  it.each([
    ['at +limit', [1, -1, 1], true],
    ['above +limit', [1.0001, 0, 0], false],
    ['below -limit', [0, -1.0001, 0], false],
    ['in z above limit', [0, 0, 5], false],
  ])('translation boundary %s -> ok=%s', (_label, translation, expected) => {
    expect(parsePeerMessage(json({ ...validPose, translation })).ok).toBe(expected);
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
    iceServers: [
      { urls: 'stun:stun.example.com:3478' },
      { urls: ['turn:turn.example.com:3478'], username: 'u', credential: 'c' },
    ],
  };

  it.each(['host', 'guest'])('accepts queue with role %s', (role) => {
    expect(parseClientMessage(json({ type: 'queue', role })).ok).toBe(true);
  });

  it('accepts leave', () => {
    expect(parseClientMessage(json({ type: 'leave' })).ok).toBe(true);
  });

  // 「どちらでも」は廃止。もう一方の役割に回される入口を残さない
  it('rejects queue with the removed role any', () => {
    expect(parseClientMessage(json({ type: 'queue', role: 'any' })).ok).toBe(false);
  });

  it('accepts queue with a valid session', () => {
    const session = 'Booth-1'.padEnd(32, 'x');
    expect(parseClientMessage(json({ type: 'queue', role: 'host', session })).ok).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['33 chars', 'a'.repeat(33)],
    ['symbol', 'a_b'],
    ['space', 'a b'],
  ])('rejects queue with an invalid session (%s)', (_label, session) => {
    expect(parseClientMessage(json({ type: 'queue', role: 'host', session })).ok).toBe(false);
  });

  it('accepts the session-role-taken error', () => {
    expect(parseServerMessage(json({ type: 'error', code: 'session-role-taken' })).ok).toBe(true);
  });

  it('accepts watch with a valid session and rejects an invalid one', () => {
    expect(parseClientMessage(json({ type: 'watch', session: 'booth-1' })).ok).toBe(true);
    expect(parseClientMessage(json({ type: 'watch', session: 'a_b' })).ok).toBe(false);
    expect(parseClientMessage(json({ type: 'watch' })).ok).toBe(false);
  });

  it('accepts signal addressed to the spectator and rejects other targets', () => {
    const payload = { sdp: 'v=0' };
    expect(parseClientMessage(json({ type: 'signal', payload, to: 'spectator' })).ok).toBe(true);
    expect(parseClientMessage(json({ type: 'signal', payload, to: 'host' })).ok).toBe(false);
  });

  it('rejects queue without role', () => {
    expect(parseClientMessage(json({ type: 'queue' })).ok).toBe(false);
  });

  it('rejects queue with an unknown field such as isRecordingOk', () => {
    expect(parseClientMessage(json({ type: 'queue', role: 'host', isRecordingOk: true })).ok).toBe(
      false,
    );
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

  it('rejects matched without role', () => {
    const rest: Record<string, unknown> = { ...matched };
    delete rest.role;
    expect(parseServerMessage(json(rest)).ok).toBe(false);
  });
});

describe('show messages in parsePeerMessage', () => {
  const segment = { type: 'show:segment', index: 2, remainingMs: 1500, sentAt: 1 };
  const topic = { type: 'show:topic', topicId: 'food-01', sentAt: 1 };
  const choices = { type: 'show:topic-choices', topicIds: ['a', 'b', 'c', 'd'], sentAt: 1 };
  const camera = { type: 'camera', cut: 'host', sentAt: 1 };
  const profile = {
    type: 'guest:profile',
    name: '山田',
    title: '会社員をしています',
    intro: 'よろしくお願いします今日は楽しみです',
  };
  const ok = (value: unknown): boolean => parsePeerMessage(json(value)).ok;

  it('accepts the five valid messages', () => {
    expect([segment, topic, choices, camera, profile].map(ok)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
  });

  it.each([
    ['negative index', { ...segment, index: -1 }],
    ['fractional index', { ...segment, index: 1.5 }],
    ['negative remainingMs', { ...segment, remainingMs: -1 }],
    ['null remainingMs (Infinity serialized)', { ...segment, remainingMs: null }],
    ['unknown cut', { ...camera, cut: 'closeup' }],
    ['empty topicId', { ...topic, topicId: '' }],
    ['65-char topicId', { ...topic, topicId: 'a'.repeat(65) }],
    ['empty topicIds', { ...choices, topicIds: [] }],
    ['5 topicIds', { ...choices, topicIds: ['a', 'b', 'c', 'd', 'e'] }],
    ['empty id in topicIds', { ...choices, topicIds: ['a', ''] }],
    ['unknown field on choices', { ...choices, extra: 1 }],
    ['empty name', { ...profile, name: '' }],
    ['empty title', { ...profile, title: '' }],
    ['empty intro', { ...profile, intro: '' }],
    ['21-char name', { ...profile, name: 'a'.repeat(GUEST_NAME_MAX_LENGTH + 1) }],
    ['title below minimum', { ...profile, title: 'a'.repeat(GUEST_TITLE_MIN_LENGTH - 1) }],
    ['intro below minimum', { ...profile, intro: 'a'.repeat(GUEST_INTRO_MIN_LENGTH - 1) }],
    ['21-char title', { ...profile, title: 'a'.repeat(GUEST_TITLE_MAX_LENGTH + 1) }],
    ['61-char intro', { ...profile, intro: 'a'.repeat(GUEST_INTRO_MAX_LENGTH + 1) }],
    ['unknown field on segment', { ...segment, extra: 1 }],
    ['unknown field on topic', { ...topic, extra: 1 }],
    ['unknown field on camera', { ...camera, extra: 1 }],
    ['unknown field on profile', { ...profile, extra: 1 }],
  ])('rejects %s', (_label, value) => {
    expect(ok(value)).toBe(false);
  });

  it('rejects Infinity remainingMs at the schema level', () => {
    expect(peerMessageSchema.safeParse({ ...segment, remainingMs: Infinity }).success).toBe(false);
  });

  it('accepts 20 emoji as name', () => {
    expect(ok({ ...profile, name: '😀'.repeat(GUEST_NAME_MAX_LENGTH) })).toBe(true);
  });

  it('rejects 21 emoji as name', () => {
    expect(ok({ ...profile, name: '😀'.repeat(GUEST_NAME_MAX_LENGTH + 1) })).toBe(false);
  });

  it('accepts remainingMs 0 and index 0', () => {
    expect(ok({ ...segment, index: 0, remainingMs: 0 })).toBe(true);
  });
});

describe('rec messages in parsePeerMessage', () => {
  const consent = { type: 'rec:consent', accepted: true, sentAt: 1 };
  const decision = { type: 'rec:decision', isRecording: false, sentAt: 1 };
  const ok = (value: unknown): boolean => parsePeerMessage(json(value)).ok;

  it('accepts valid rec:consent and rec:decision', () => {
    expect([consent, decision].map(ok)).toEqual([true, true]);
  });

  it('rejects non-boolean accepted / isRecording', () => {
    expect(ok({ ...consent, accepted: 'true' })).toBe(false);
    expect(ok({ ...decision, isRecording: 1 })).toBe(false);
  });

  it('rejects non-finite or missing sentAt', () => {
    expect(ok({ ...consent, sentAt: 'x' })).toBe(false);
    expect(ok({ type: 'rec:decision', isRecording: true })).toBe(false);
  });

  it('rejects extra keys', () => {
    expect(ok({ ...consent, extra: 1 })).toBe(false);
    expect(ok({ ...decision, extra: 1 })).toBe(false);
  });
});

describe('parsePeerMessage guest:look', () => {
  const look = { type: 'guest:look', look: DEFAULT_GUEST_LOOK, sentAt: 1 };
  const ok = (value: unknown): boolean => parsePeerMessage(json(value)).ok;

  it('accepts a valid look', () => {
    expect(ok(look)).toBe(true);
  });

  it('rejects an unknown id or a color index outside the palette', () => {
    expect(ok({ ...look, look: { ...DEFAULT_GUEST_LOOK, hair: 'pompadour' } })).toBe(false);
    expect(ok({ ...look, look: { ...DEFAULT_GUEST_LOOK, skin: 99 } })).toBe(false);
  });

  it('rejects extra keys in look and in the message', () => {
    expect(ok({ ...look, look: { ...DEFAULT_GUEST_LOOK, extra: 1 } })).toBe(false);
    expect(ok({ ...look, extra: 1 })).toBe(false);
  });

  it('rejects missing look or sentAt', () => {
    expect(ok({ type: 'guest:look', sentAt: 1 })).toBe(false);
    expect(ok({ type: 'guest:look', look: DEFAULT_GUEST_LOOK })).toBe(false);
  });
});

describe('caption:live in parsePeerMessage', () => {
  const live = { type: 'caption:live', text: 'こんにちは', isFinal: false, sentAt: 1 };
  const ok = (value: unknown): boolean => parsePeerMessage(json(value)).ok;

  it('accepts a recognized text', () => {
    expect(ok(live)).toBe(true);
  });
  it('accepts an empty text', () => {
    expect(ok({ ...live, text: '' })).toBe(true);
  });
  it('rejects a text over the limit', () => {
    expect(ok({ ...live, text: 'あ'.repeat(LIVE_CAPTION_MAX_LENGTH + 1) })).toBe(false);
  });
  it('rejects a missing isFinal', () => {
    expect(ok({ type: 'caption:live', text: 'a', sentAt: 1 })).toBe(false);
  });
});

describe('spectator server messages', () => {
  it('accepts session-status with valid seat statuses', () => {
    const message = { type: 'session-status', host: 'paired', guest: 'absent' };
    expect(parseServerMessage(json(message)).ok).toBe(true);
  });

  it('rejects session-status with an unknown seat status', () => {
    const message = { type: 'session-status', host: 'busy', guest: 'absent' };
    expect(parseServerMessage(json(message)).ok).toBe(false);
  });

  it.each(['watching', 'spectator-joined'])('accepts %s with iceServers', (type) => {
    expect(parseServerMessage(json({ type, iceServers: [{ urls: 'stun:x.test' }] })).ok).toBe(true);
  });

  it('accepts spectator-left, a spectator-origin signal and session-spectator-taken', () => {
    expect(parseServerMessage(json({ type: 'spectator-left' })).ok).toBe(true);
    const signal = { type: 'signal', payload: { sdp: 'v=0' }, from: 'spectator' };
    expect(parseServerMessage(json(signal)).ok).toBe(true);
    const error = { type: 'error', code: 'session-spectator-taken' };
    expect(parseServerMessage(json(error)).ok).toBe(true);
  });
});
