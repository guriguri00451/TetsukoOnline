import { DEFAULT_GUEST_LOOK, type PeerMessage } from '@tetsuko/shared';
import { describe, expect, it } from 'vitest';
import { createRestTarget } from './headTarget';
import {
  acceptGuestLook,
  createGuestLookMessage,
  describeServerError,
  describeSignalingClose,
  INITIAL_CALL_STATE,
  PEER_LEFT_NOTICE,
  PEER_LEFT_NOTICE_MS,
  PoseSender,
  seatForRole,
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

describe('seatForRole', () => {
  it('uses the host seat until the role is known', () => {
    expect(seatForRole(null)).toBe('host');
  });
  it('maps guest to the guest seat', () => {
    expect(seatForRole('guest')).toBe('guest');
  });
});

describe('describe* messages', () => {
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

const inCall: CallState = { phase: 'in-call', role: 'host' };
const stopped: CallState = { ...INITIAL_CALL_STATE, phase: 'stopped' };
const matchedEvent: CallEvent = {
  type: 'server',
  message: { type: 'matched', role: 'guest', iceServers: [] },
};
const peerLeftEvent: CallEvent = { type: 'server', message: { type: 'peer-left' } };

describe('transitionCall', () => {
  it('matched で通話中になり、役割が入る', () => {
    const { state, effects } = transitionCall(INITIAL_CALL_STATE, matchedEvent);
    expect(state).toEqual({ phase: 'in-call', role: 'guest' });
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
    expect(effects).toEqual(['release-peer', 'send-queue', 'notify-peer-left']);
    expect(state).toEqual(INITIAL_CALL_STATE);
  });

  it('司会が退出した guest も peer-left で通知し、待機に戻る（次は host になりうる）', () => {
    const guestInCall: CallState = { phase: 'in-call', role: 'guest' };
    const { state, effects } = transitionCall(guestInCall, peerLeftEvent);
    expect(effects).toContain('notify-peer-left');
    expect(state.role).toBeNull();
    const rematched = transitionCall(state, {
      type: 'server',
      message: { type: 'matched', role: 'host', iceServers: [] },
    });
    expect(rematched.state).toEqual({ phase: 'in-call', role: 'host' });
  });

  it('自分の skip・stop・接続失敗では通知しない', () => {
    for (const event of [
      { type: 'skip' },
      { type: 'stop' },
      { type: 'connection-failed' },
    ] as const) {
      expect(transitionCall(inCall, event).effects).not.toContain('notify-peer-left');
    }
  });

  it('待機中の peer-left では通知しない', () => {
    expect(transitionCall(INITIAL_CALL_STATE, peerLeftEvent).effects).not.toContain(
      'notify-peer-left',
    );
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

describe('peer-left notice', () => {
  it('文言と表示時間が仕様どおり', () => {
    expect(PEER_LEFT_NOTICE).toBe('相手が退出しました');
    expect(PEER_LEFT_NOTICE_MS).toBe(4000);
  });
});

describe('guest:look の送受信', () => {
  const look = DEFAULT_GUEST_LOOK;
  const lookMessage: PeerMessage = { type: 'guest:look', look, sentAt: 5 };

  it('ゲストはチャネル open で guest:look を作る', () => {
    expect(createGuestLookMessage('guest', look, 5)).toEqual(lookMessage);
  });

  it('司会と役割未確定では guest:look を作らない', () => {
    expect([
      createGuestLookMessage('host', look, 5),
      createGuestLookMessage(null, look, 5),
    ]).toEqual([null, null]);
  });

  it('司会が受けた guest:look は見た目として取り出す', () => {
    expect(acceptGuestLook('host', lookMessage)).toEqual(look);
  });

  it('ゲストが受けた guest:look は無視する', () => {
    expect(acceptGuestLook('guest', lookMessage)).toBeNull();
  });

  it('guest:look 以外のメッセージは無視する', () => {
    expect(acceptGuestLook('host', { type: 'face:lost', sentAt: 1 })).toBeNull();
  });
});
