import type { ServerMessage } from '@tetsuko/shared';

export type Role = 'host' | 'guest';

export interface SignalingState {
  /** `joined` を受けるまで null。peer-left で guest は host に昇格する（サーバが役割変更を通知しないため、クライアントが追従する）。 */
  role: Role | null;
  /** remote description 適用済みか。false の間に届いた candidate は pendingCandidates に貯める。 */
  isRemoteDescriptionSet: boolean;
  pendingCandidates: string[];
}

/** 純粋関数の結果。peer.ts はこの順に実行するだけ。 */
export type SignalingAction =
  | { type: 'create-offer' }
  | { type: 'apply-offer'; sdp: string }
  | { type: 'apply-answer'; sdp: string }
  | { type: 'add-candidate'; candidate: string }
  | { type: 'reset-peer' }
  | { type: 'fail'; reason: string };

export interface SignalingTransition {
  state: SignalingState;
  actions: SignalingAction[];
}

export const INITIAL_SIGNALING_STATE: SignalingState = {
  role: null,
  isRemoteDescriptionSet: false,
  pendingCandidates: [],
};

const fail = (state: SignalingState, reason: string): SignalingTransition => ({
  state,
  actions: [{ type: 'fail', reason }],
});

const negotiationReset = (role: Role | null): SignalingState => ({
  ...INITIAL_SIGNALING_STATE,
  role,
});

function onSignal(
  state: SignalingState,
  payload: Extract<ServerMessage, { type: 'signal' }>['payload'],
): SignalingTransition {
  if (state.role === null) return fail(state, 'signal received before joined');

  if ('candidate' in payload) {
    if (!state.isRemoteDescriptionSet) {
      return {
        state: { ...state, pendingCandidates: [...state.pendingCandidates, payload.candidate] },
        actions: [],
      };
    }
    return { state, actions: [{ type: 'add-candidate', candidate: payload.candidate }] };
  }

  // SDP の種別は payload に載らないので、役割から決まる（host が受けるのは answer、guest が受けるのは offer）。
  if (state.isRemoteDescriptionSet) return fail(state, 'duplicate remote description');
  const flushed: SignalingAction[] = state.pendingCandidates.map((candidate) => ({
    type: 'add-candidate',
    candidate,
  }));
  const applied: SignalingAction =
    state.role === 'host'
      ? { type: 'apply-answer', sdp: payload.sdp }
      : { type: 'apply-offer', sdp: payload.sdp };
  return {
    state: { ...state, isRemoteDescriptionSet: true, pendingCandidates: [] },
    actions: [applied, ...flushed],
  };
}

export function transitionSignaling(
  state: SignalingState,
  message: ServerMessage,
): SignalingTransition {
  switch (message.type) {
    case 'joined':
      return { state: { ...negotiationReset(message.role) }, actions: [] };
    case 'peer-joined':
      if (state.role === null) return fail(state, 'peer-joined received before joined');
      // offer を出すのは host だけ。guest は相手の offer を待つ。
      if (state.role === 'guest') return { state, actions: [] };
      return {
        state: negotiationReset(state.role),
        actions: [{ type: 'reset-peer' }, { type: 'create-offer' }],
      };
    case 'signal':
      return onSignal(state, message.payload);
    case 'peer-left':
      // host が抜けたら残った guest が次の相手に対する host になる（サーバ rooms.ts と同じ規則）。
      return {
        state: negotiationReset(state.role === null ? null : 'host'),
        actions: [{ type: 'reset-peer' }],
      };
    case 'error':
      return fail(state, `server error: ${message.code}`);
    case 'queued':
    case 'matched':
      // TODO(T-205): マッチング用メッセージは未対応（T-205 で実装する）
      return { state, actions: [] };
  }
}
