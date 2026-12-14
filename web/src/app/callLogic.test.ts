import type { PeerMessage } from '@tetsuko/shared';
import { describe, expect, it } from 'vitest';
import { createRestTarget } from './headTarget';
import {
  describeServerError,
  describeSignalingClose,
  INITIAL_CALL_STATE,
  nextRole,
  parseCallRequest,
  PoseSender,
  seatForRole,
  shouldClearNotice,
  transitionCall,
  type CallEvent,
  type CallState,
} from './callLogic';

const expression = { jawOpen: 0.1, mouthPucker: 0, mouthSmile: 0 };
const face = { target: createRestTarget(), expression };

function createSender(isOpen = true): { sender: PoseSender; sent: PeerMessage[] } {
  const sent: PeerMessage[] = [];
  const sender = new PoseSender((message) => {
    if (!isOpen) return false;
    sent.push(message);
    return true;
  });
  return { sender, sent };
}

describe('parseCallRequest', () => {
  it('returns local when room is absent', () => {
    expect(parseCallRequest('?jawDrop=2')).toEqual({ kind: 'local' });
  });
  it('returns the room name when valid', () => {
    expect(parseCallRequest('?room=test-1')).toEqual({ kind: 'room', room: 'test-1' });
  });
  it.each(['', 'Test', 'a b', 'x'.repeat(33)])('rejects invalid room "%s"', (room) => {
    expect(parseCallRequest(`?room=${encodeURIComponent(room)}`).kind).toBe('invalid');
  });
});

describe('nextRole', () => {
  it('takes the role from joined', () => {
    expect(nextRole(null, { type: 'joined', role: 'guest' })).toBe('guest');
  });
  it('promotes a guest to host when the peer leaves', () => {
    expect(nextRole('guest', { type: 'peer-left' })).toBe('host');
  });
  it('stays null when peer-left arrives before joined', () => {
    expect(nextRole(null, { type: 'peer-left' })).toBeNull();
  });
  it('keeps the role on other messages', () => {
    expect(nextRole('guest', { type: 'peer-joined' })).toBe('guest');
  });
});

describe('seatForRole', () => {
  it('uses the host seat until the role is known', () => {
    expect(seatForRole(null)).toBe('host');
  });
  it('maps guest to the guest seat', () => {
    expect(seatForRole('guest')).toBe('guest');
  });
});

describe('describe* messages', () => {
  it('says the room is full for room-full', () => {
    expect(describeServerError('room-full')).toContain('満室');
  });
  it('mentions invalid-message by code', () => {
    expect(describeServerError('invalid-message')).toContain('invalid-message');
  });
  it('includes code and reason for an abnormal close', () => {
    expect(describeSignalingClose({ code: 1006, reason: '' })).toContain('1006');
  });
});

describe('PoseSender', () => {
  it('sends the first pose and throttles the next one within the interval', () => {
    const { sender, sent } = createSender();
    sender.tick(face, 0);
    sender.tick(face, 10);
    expect(sent.map((m) => m.type)).toEqual(['pose']);
  });
  it('sends again once the interval has passed', () => {
    const { sender, sent } = createSender();
    sender.tick(face, 0);
    sender.tick(face, 34);
    expect(sent).toHaveLength(2);
  });
  it('sends face:lost only once while the face stays lost', () => {
    const { sender, sent } = createSender();
    sender.tick(null, 0);
    sender.tick(null, 100);
    expect(sent.map((m) => m.type)).toEqual(['face:lost']);
  });
  it('sends face:lost again after the face came back and was lost again', () => {
    const { sender, sent } = createSender();
    sender.tick(null, 0);
    sender.tick(face, 50);
    sender.tick(null, 100);
    expect(sent.map((m) => m.type)).toEqual(['face:lost', 'pose', 'face:lost']);
  });
  it('retries the pose on the next tick when the channel was not open', () => {
    let isOpen = false;
    const sent: PeerMessage[] = [];
    const sender = new PoseSender((message) => {
      if (isOpen) sent.push(message);
      return isOpen;
    });
    sender.tick(face, 0);
    isOpen = true;
    sender.tick(face, 1);
    expect(sent).toHaveLength(1);
  });
  it('resends face:lost after reset so a new peer learns the state', () => {
    const { sender, sent } = createSender();
    sender.tick(null, 0);
    sender.reset();
    sender.tick(null, 10);
    expect(sent).toHaveLength(2);
  });
});

describe('shouldClearNotice', () => {
  it('clears on peer-joined', () => {
    expect(shouldClearNotice('host', { type: 'peer-joined' })).toBe(true);
  });
  it('clears on the first joined, when the role was not decided yet', () => {
    expect(shouldClearNotice(null, { type: 'joined', role: 'host' })).toBe(true);
  });
  it('keeps the notice on the joined that follows peer-left', () => {
    const afterPeerLeft = nextRole('guest', { type: 'peer-left' });
    expect(shouldClearNotice(afterPeerLeft, { type: 'joined', role: 'host' })).toBe(false);
  });
  it('keeps the notice on peer-left itself', () => {
    expect(shouldClearNotice('host', { type: 'peer-left' })).toBe(false);
  });
});

const inCall: CallState = { phase: 'in-call', role: 'host', isRecordingAllowed: true };
const stopped: CallState = { ...INITIAL_CALL_STATE, phase: 'stopped' };
const matchedEvent: CallEvent = {
  type: 'server',
  message: { type: 'matched', role: 'guest', isRecordingAllowed: true, iceServers: [] },
};
const peerLeftEvent: CallEvent = { type: 'server', message: { type: 'peer-left' } };

describe('transitionCall', () => {
  it('matched で通話中になり、役割と録画可否が入る', () => {
    const { state, effects } = transitionCall(INITIAL_CALL_STATE, matchedEvent);
    expect(state).toEqual({ phase: 'in-call', role: 'guest', isRecordingAllowed: true });
    expect(effects).toEqual([]);
  });

  it('通話中に別の matched が来たら前の相手を外す', () => {
    expect(transitionCall(inCall, matchedEvent).effects).toEqual(['release-peer']);
  });

  it('skip は leave → 相手を外す → queue の順で、待機中に戻る', () => {
    const { state, effects } = transitionCall(inCall, { type: 'skip' });
    expect(effects).toEqual(['send-leave', 'release-peer', 'send-queue']);
    expect(state).toEqual(INITIAL_CALL_STATE);
  });

  it('peer-left で相手を外して自動で queue を送り直す', () => {
    const { state, effects } = transitionCall(inCall, peerLeftEvent);
    expect(effects).toEqual(['release-peer', 'send-queue']);
    expect(state.phase).toBe('waiting');
    expect(state.isRecordingAllowed).toBe(false);
  });

  it('接続 failed で leave してから相手を外して queue を送り直す', () => {
    const { effects } = transitionCall(inCall, { type: 'connection-failed' });
    expect(effects).toEqual(['send-leave', 'release-peer', 'send-queue']);
  });

  it('待機中の peer-left（skip 直後の遅延など）では queue を二重に送らない', () => {
    expect(transitionCall(INITIAL_CALL_STATE, peerLeftEvent).effects).toEqual([]);
  });

  it('待機中の failed は無視する', () => {
    expect(transitionCall(INITIAL_CALL_STATE, { type: 'connection-failed' }).effects).toEqual([]);
  });

  it('stop は leave して停止状態になる', () => {
    const { state, effects } = transitionCall(inCall, { type: 'stop' });
    expect(effects).toEqual(['send-leave', 'release-peer']);
    expect(state.phase).toBe('stopped');
  });

  it.each<CallEvent>([
    peerLeftEvent,
    matchedEvent,
    { type: 'connection-failed' },
    { type: 'skip' },
    { type: 'stop' },
  ])('stop の後は %o でも queue を送らず何もしない', (event) => {
    const { state, effects } = transitionCall(stopped, event);
    expect(effects).toEqual([]);
    expect(state).toBe(stopped);
  });
});
