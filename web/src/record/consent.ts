import type { PeerMessage } from '@tetsuko/shared';

export type ConsentRole = 'host' | 'guest';
export type ConsentStage = 'idle' | 'asking' | 'waiting-peer' | 'decided';

/** 自分の回答期限。無回答は NG として扱う。 */
export const OWN_ANSWER_TIMEOUT_MS = 10_000;
/** 司会がゲストの回答を待つ期限。自分の期限より長いのは、ゲストの 10 秒目の回答が届く通信の遅れ分。 */
export const HOST_DECISION_TIMEOUT_MS = 12_000;

export interface ConsentState {
  role: ConsentRole;
  stage: ConsentStage;
  startedAtMs: number | null;
  /** 自分の回答。null は未回答。 */
  ownAnswer: boolean | null;
  /** 司会だけが使う。ゲストの回答（自分の回答前に届いても覚えておく）。 */
  peerAnswer: boolean | null;
  /** stage が decided のときだけ意味を持つ。 */
  isRecording: boolean;
}

export type ConsentEvent =
  | { type: 'start'; nowMs: number }
  | { type: 'answer'; accepted: boolean; nowMs: number }
  | { type: 'peer-message'; message: PeerMessage; nowMs: number }
  | { type: 'tick'; nowMs: number }
  | { type: 'reset' };

export type ConsentEffect =
  { type: 'send'; message: PeerMessage } | { type: 'decided'; isRecording: boolean };

export interface ConsentTransition {
  state: ConsentState;
  effects: ConsentEffect[];
}

export function createConsentState(role: ConsentRole): ConsentState {
  return {
    role,
    stage: 'idle',
    startedAtMs: null,
    ownAnswer: null,
    peerAnswer: null,
    isRecording: false,
  };
}

const ignore = (state: ConsentState): ConsentTransition => ({ state, effects: [] });

/** 自分の回答が確定した直後の遷移。ゲストは送信、司会は決定できるか確認する。 */
function applyOwnAnswer(state: ConsentState, accepted: boolean, nowMs: number): ConsentTransition {
  const next: ConsentState = { ...state, stage: 'waiting-peer', ownAnswer: accepted };
  if (state.role === 'guest') {
    return {
      state: next,
      effects: [{ type: 'send', message: { type: 'rec:consent', accepted, sentAt: nowMs } }],
    };
  }
  return maybeDecide(next, nowMs);
}

/** 司会のみ：両者の回答がそろったか 12 秒の期限なら決める。 */
function maybeDecide(state: ConsentState, nowMs: number): ConsentTransition {
  if (state.role !== 'host' || state.stage !== 'waiting-peer' || state.startedAtMs === null) {
    return ignore(state);
  }
  const isBothAnswered = state.ownAnswer !== null && state.peerAnswer !== null;
  const isExpired = nowMs - state.startedAtMs >= HOST_DECISION_TIMEOUT_MS;
  if (!isBothAnswered && !isExpired) return ignore(state);
  const isRecording = state.ownAnswer === true && state.peerAnswer === true;
  return {
    state: { ...state, stage: 'decided', isRecording },
    effects: [
      { type: 'send', message: { type: 'rec:decision', isRecording, sentAt: nowMs } },
      { type: 'decided', isRecording },
    ],
  };
}

function handlePeerMessage(
  state: ConsentState,
  message: PeerMessage,
  nowMs: number,
): ConsentTransition {
  if (state.stage === 'idle' || state.stage === 'decided') return ignore(state);
  if (state.role === 'host' && message.type === 'rec:consent') {
    if (state.peerAnswer !== null) return ignore(state);
    return maybeDecide({ ...state, peerAnswer: message.accepted }, nowMs);
  }
  // ゲストは自分の回答前（asking）に決定が届いても、司会が正なのでそのまま従う。
  if (state.role === 'guest' && message.type === 'rec:decision') {
    return {
      state: { ...state, stage: 'decided', isRecording: message.isRecording },
      effects: [{ type: 'decided', isRecording: message.isRecording }],
    };
  }
  return ignore(state);
}

function handleTick(state: ConsentState, nowMs: number): ConsentTransition {
  if (state.startedAtMs === null) return ignore(state);
  if (state.stage === 'asking' && nowMs - state.startedAtMs >= OWN_ANSWER_TIMEOUT_MS) {
    return applyOwnAnswer(state, false, nowMs);
  }
  return maybeDecide(state, nowMs);
}

export function transitionConsent(state: ConsentState, event: ConsentEvent): ConsentTransition {
  switch (event.type) {
    case 'reset':
      return { state: createConsentState(state.role), effects: [] };
    case 'start':
      if (state.stage !== 'idle') return ignore(state);
      return { state: { ...state, stage: 'asking', startedAtMs: event.nowMs }, effects: [] };
    case 'answer':
      if (state.stage !== 'asking') return ignore(state);
      return applyOwnAnswer(state, event.accepted, event.nowMs);
    case 'peer-message':
      return handlePeerMessage(state, event.message, event.nowMs);
    case 'tick':
      return handleTick(state, event.nowMs);
  }
}

/** 自分の回答の残り ms（asking 以外は 0）。 */
export function getOwnAnswerRemainingMs(state: ConsentState, nowMs: number): number {
  if (state.stage !== 'asking' || state.startedAtMs === null) return 0;
  return Math.max(0, OWN_ANSWER_TIMEOUT_MS - (nowMs - state.startedAtMs));
}

export function getConsentStage(state: ConsentState): ConsentStage {
  return state.stage;
}
