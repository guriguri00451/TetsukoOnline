import { describe, expect, it } from 'vitest';
import {
  INITIAL_SIGNALING_STATE,
  transitionSignaling,
  type SignalingState,
} from './signalingState';

const hostState: SignalingState = { ...INITIAL_SIGNALING_STATE, role: 'host' };
const guestState: SignalingState = { ...INITIAL_SIGNALING_STATE, role: 'guest' };

describe('transitionSignaling', () => {
  it('joined で役割が記録される', () => {
    const { state, actions } = transitionSignaling(INITIAL_SIGNALING_STATE, {
      type: 'joined',
      role: 'guest',
    });
    expect(state.role).toBe('guest');
    expect(actions).toEqual([]);
  });

  it('host が peer-joined を受けると offer を作る', () => {
    const { actions } = transitionSignaling(hostState, { type: 'peer-joined' });
    expect(actions).toEqual([{ type: 'reset-peer' }, { type: 'create-offer' }]);
  });

  it('guest が peer-joined を受けても何もしない', () => {
    const { actions } = transitionSignaling(guestState, { type: 'peer-joined' });
    expect(actions).toEqual([]);
  });

  it('guest が sdp を受けると offer として適用する', () => {
    const { state, actions } = transitionSignaling(guestState, {
      type: 'signal',
      payload: { sdp: 'offer-sdp' },
    });
    expect(actions).toEqual([{ type: 'apply-offer', sdp: 'offer-sdp' }]);
    expect(state.isRemoteDescriptionSet).toBe(true);
  });

  it('host が sdp を受けると answer として適用する', () => {
    const { actions } = transitionSignaling(hostState, {
      type: 'signal',
      payload: { sdp: 'answer-sdp' },
    });
    expect(actions).toEqual([{ type: 'apply-answer', sdp: 'answer-sdp' }]);
  });

  it('description 前の candidate はキューに貯まり、何も実行されない', () => {
    const { state, actions } = transitionSignaling(guestState, {
      type: 'signal',
      payload: { candidate: 'c1' },
    });
    expect(actions).toEqual([]);
    expect(state.pendingCandidates).toEqual(['c1']);
  });

  it('description 適用時にキューの candidate が順に追加される', () => {
    const queued = transitionSignaling(
      transitionSignaling(guestState, { type: 'signal', payload: { candidate: 'c1' } }).state,
      { type: 'signal', payload: { candidate: 'c2' } },
    ).state;

    const { state, actions } = transitionSignaling(queued, {
      type: 'signal',
      payload: { sdp: 'offer-sdp' },
    });

    expect(actions).toEqual([
      { type: 'apply-offer', sdp: 'offer-sdp' },
      { type: 'add-candidate', candidate: 'c1' },
      { type: 'add-candidate', candidate: 'c2' },
    ]);
    expect(state.pendingCandidates).toEqual([]);
  });

  it('description 適用後の candidate はそのまま追加される', () => {
    const applied: SignalingState = { ...guestState, isRemoteDescriptionSet: true };
    const { actions } = transitionSignaling(applied, {
      type: 'signal',
      payload: { candidate: 'c3' },
    });
    expect(actions).toEqual([{ type: 'add-candidate', candidate: 'c3' }]);
  });

  it('description が二重に届いたらエラーにする', () => {
    const applied: SignalingState = { ...hostState, isRemoteDescriptionSet: true };
    const { actions } = transitionSignaling(applied, { type: 'signal', payload: { sdp: 'x' } });
    expect(actions).toEqual([{ type: 'fail', reason: 'duplicate remote description' }]);
  });

  it('host が matched を受けるとその場で offer を作る（iceServers を先に渡す）', () => {
    const iceServers = [{ urls: 'stun:example.test' }];
    const { state, actions } = transitionSignaling(INITIAL_SIGNALING_STATE, {
      type: 'matched',
      role: 'host',
      isRecordingAllowed: false,
      iceServers,
    });
    expect(state.role).toBe('host');
    expect(actions).toEqual([
      { type: 'reset-peer' },
      { type: 'set-ice-servers', iceServers },
      { type: 'create-offer' },
    ]);
  });

  it('guest が matched を受けても offer は作らず、iceServers だけ渡す', () => {
    const iceServers = [{ urls: 'turn:example.test', username: 'u', credential: 'c' }];
    const { state, actions } = transitionSignaling(INITIAL_SIGNALING_STATE, {
      type: 'matched',
      role: 'guest',
      isRecordingAllowed: true,
      iceServers,
    });
    expect(state.role).toBe('guest');
    expect(actions).toEqual([{ type: 'reset-peer' }, { type: 'set-ice-servers', iceServers }]);
  });

  it('前の相手の交渉状態は matched で捨てられる', () => {
    const busy: SignalingState = {
      role: 'guest',
      isRemoteDescriptionSet: true,
      pendingCandidates: ['c1'],
    };
    const { state } = transitionSignaling(busy, {
      type: 'matched',
      role: 'guest',
      isRecordingAllowed: false,
      iceServers: [],
    });
    expect(state).toEqual({ ...INITIAL_SIGNALING_STATE, role: 'guest' });
  });

  it('queued は何もしない', () => {
    const { state, actions } = transitionSignaling(INITIAL_SIGNALING_STATE, { type: 'queued' });
    expect(state).toBe(INITIAL_SIGNALING_STATE);
    expect(actions).toEqual([]);
  });

  it('peer-left で交渉状態も役割も初期状態に戻る', () => {
    const busy: SignalingState = {
      role: 'host',
      isRemoteDescriptionSet: true,
      pendingCandidates: ['c1'],
    };
    const { state, actions } = transitionSignaling(busy, { type: 'peer-left' });
    expect(state).toEqual(INITIAL_SIGNALING_STATE);
    expect(actions).toEqual([{ type: 'reset-peer' }]);
  });

  it('guest が peer-left を受けても host に昇格しない', () => {
    const { state } = transitionSignaling(guestState, { type: 'peer-left' });
    expect(state.role).toBeNull();
  });

  it('matched 前の signal はエラーになり candidate も貯めない', () => {
    const { state, actions } = transitionSignaling(INITIAL_SIGNALING_STATE, {
      type: 'signal',
      payload: { candidate: 'c1' },
    });
    expect(actions).toEqual([{ type: 'fail', reason: 'signal received before matched' }]);
    expect(state.pendingCandidates).toEqual([]);
  });

  it('joined 前の peer-joined はエラーになる', () => {
    const { actions } = transitionSignaling(INITIAL_SIGNALING_STATE, { type: 'peer-joined' });
    expect(actions).toEqual([{ type: 'fail', reason: 'peer-joined received before joined' }]);
  });

  it('サーバの error メッセージは理由付きの fail になる', () => {
    const { actions } = transitionSignaling(INITIAL_SIGNALING_STATE, {
      type: 'error',
      code: 'room-full',
    });
    expect(actions).toEqual([{ type: 'fail', reason: 'server error: room-full' }]);
  });
});
