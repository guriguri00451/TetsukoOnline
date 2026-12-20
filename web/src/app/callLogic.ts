import type { GuestLook, PeerMessage, ServerMessage } from '@tetsuko/shared';

import type { ExpressionWeights } from '../face/expression';
import type { Role } from '../net/signalingState';
import { encodePose, shouldSendPose } from './remotePose';
import type { HeadTarget } from './headTarget';

type GuestLookMessage = Extract<PeerMessage, { type: 'guest:look' }>;

/** 通話中に相手が退出・切断して待機に戻ったときの通知（自分のスキップでは出さない） */
export const PEER_LEFT_NOTICE = '相手が退出しました';
export const PEER_LEFT_NOTICE_MS = 4000;

export const AUDIO_PLAY_PROMPT = '画面をクリックすると相手の声が聞こえます';

export type Seat = 'host' | 'guest';

/** matched を受けるまでは仮に司会席へ座る（役割が決まったら席を移す） */
export function seatForRole(role: Role | null): Seat {
  return role ?? 'host';
}

export function opposite(seat: Seat): Seat {
  return seat === 'host' ? 'guest' : 'host';
}

export function describeServerError(
  code: Extract<ServerMessage, { type: 'error' }>['code'],
): string {
  switch (code) {
    case 'session-role-taken':
      return 'この役割はもう使われています（同じセッションの同じ役割は 1 人だけです）';
    case 'session-spectator-taken':
      return 'このセッションにはすでに観戦者がいます（観戦は 1 セッション 1 人です）';
    case 'invalid-message':
      return 'サーバに不正なメッセージとして拒否されました（invalid-message）。ページを再読み込みしてください';
  }
}

const WS_CLOSE_NORMAL = 1000;

export function describeSignalingClose(info: { code: number; reason: string }): string {
  const detail = info.reason ? `${info.code}: ${info.reason}` : `コード ${info.code}`;
  if (info.code === WS_CLOSE_NORMAL) return `サーバとの接続が終了しました（${detail}）`;
  return `サーバとの接続が切れました（${detail}）。ページを再読み込みしてください`;
}

/**
 * 自分の姿勢を送る判断。30Hz 以下に間引き、顔ロストは遷移時に 1 回だけ送る
 * （reliable・ordered なので繰り返さなくても届く）。送れなかった（チャネル未オープン）ときは
 * 送信済みにせず、次の機会にやり直す。
 */
export class PoseSender {
  private lastSentMs: number | null = null;
  private isLostSent = false;

  constructor(private readonly send: (message: PeerMessage) => boolean) {}

  /** face が null なら顔ロスト */
  tick(face: { target: HeadTarget; expression: ExpressionWeights } | null, nowMs: number): void {
    if (face === null) {
      if (this.isLostSent) return;
      this.isLostSent = this.send({ type: 'face:lost', sentAt: nowMs });
      return;
    }
    if (!shouldSendPose(this.lastSentMs, nowMs)) return;
    if (!this.send(encodePose(face.target, face.expression, nowMs))) return;
    this.lastSentMs = nowMs;
    this.isLostSent = false;
  }

  /** 新しい接続では相手が状態を持たないので、最初から送り直す */
  reset(): void {
    this.lastSentMs = null;
    this.isLostSent = false;
  }
}

export type CallPhase = 'waiting' | 'in-call' | 'stopped';

export interface CallState {
  phase: CallPhase;
  role: Role | null;
}

export type CallEvent =
  | { type: 'server'; message: ServerMessage }
  | { type: 'connection-failed' }
  | { type: 'skip' }
  | { type: 'stop' };

/** 配列の順に実行すること（skip は leave → queue の順）。 */
export type CallEffect = 'send-leave' | 'send-queue' | 'release-peer' | 'notify-peer-left';

export interface CallTransition {
  state: CallState;
  effects: CallEffect[];
}

/** 接続直後（queue はソケット open 時に signaling が送る）。 */
export const INITIAL_CALL_STATE: CallState = {
  phase: 'waiting',
  role: null,
};

const WAITING_STATE: CallState = INITIAL_CALL_STATE;

/**
 * 通話フローの判断。stopped は終端で、以後のイベントでは queue を送らない。
 * WHY: waiting 中の peer-left は無視する。skip 直後にサーバが送った peer-left が遅れて届いても、
 * 二重に queue を送らないため。
 */
export function transitionCall(state: CallState, event: CallEvent): CallTransition {
  if (state.phase === 'stopped') return { state, effects: [] };
  const hasPeer = state.phase === 'in-call';

  switch (event.type) {
    case 'stop':
      return {
        state: { ...WAITING_STATE, phase: 'stopped' },
        effects: hasPeer ? ['send-leave', 'release-peer'] : ['send-leave'],
      };
    case 'skip':
      return { state: WAITING_STATE, effects: ['send-leave', 'release-peer', 'send-queue'] };
    case 'connection-failed':
      // サーバ上はまだ組のままなので、leave で解消してから並び直す。
      if (!hasPeer) return { state, effects: [] };
      return { state: WAITING_STATE, effects: ['send-leave', 'release-peer', 'send-queue'] };
    case 'server':
      return transitionByServerMessage(state, event.message);
  }
}

function transitionByServerMessage(state: CallState, message: ServerMessage): CallTransition {
  switch (message.type) {
    case 'matched':
      return {
        state: { phase: 'in-call', role: message.role },
        effects: state.phase === 'in-call' ? ['release-peer'] : [],
      };
    case 'peer-left':
      if (state.phase !== 'in-call') return { state, effects: [] };
      return { state: WAITING_STATE, effects: ['release-peer', 'send-queue', 'notify-peer-left'] };
    default:
      return { state, effects: [] };
  }
}

/** チャネル open 直後にゲストだけが 1 回送る見た目。司会・役割未確定のときは送らない */
export function createGuestLookMessage(
  role: Role | null,
  look: GuestLook,
  nowMs: number,
): GuestLookMessage | null {
  if (role !== 'guest') return null;
  return { type: 'guest:look', look, sentAt: nowMs };
}

/** guest:look を受けてよいのは司会だけ（ゲスト→司会の向き）。ゲストが受けたものは捨てる */
export function acceptGuestLook(role: Role | null, message: PeerMessage): GuestLook | null {
  if (role !== 'host' || message.type !== 'guest:look') return null;
  return message.look;
}
