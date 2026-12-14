import { roomNameSchema, type PeerMessage, type ServerMessage } from '@tetsuko/shared';
import type { ExpressionWeights } from '../face/expression';
import type { Role } from '../net/signalingState';
import { encodePose, shouldSendPose } from './remotePose';
import type { HeadTarget } from './headTarget';

export const PEER_LEFT_NOTICE = '相手が退出しました（再入室を待っています）';
export const AUDIO_PLAY_PROMPT = '画面をクリックすると相手の声が聞こえます';

export type CallRequest =
  { kind: 'local' } | { kind: 'room'; room: string } | { kind: 'invalid'; reason: string };

/** `?room=` が無ければ M0 のローカル表示。あっても不正な名前は握りつぶさず理由を返す */
export function parseCallRequest(search: string): CallRequest {
  const raw = new URLSearchParams(search).get('room');
  if (raw === null) return { kind: 'local' };
  const result = roomNameSchema.safeParse(raw);
  if (!result.success) {
    return {
      kind: 'invalid',
      reason: `ルーム名は半角英小文字・数字・ハイフンの 1〜32 文字で指定してください（room=${raw}）`,
    };
  }
  return { kind: 'room', room: result.data };
}

export type Seat = 'host' | 'guest';

/** joined を受けるまでは仮に司会席へ座る（役割が決まったら席を移す） */
export function seatForRole(role: Role | null): Seat {
  return role ?? 'host';
}

export function opposite(seat: Seat): Seat {
  return seat === 'host' ? 'guest' : 'host';
}

/**
 * サーバのメッセージから自分の役割を追う。
 * peer-left で残った側は host に繰り上がる（サーバ rooms.ts と同じ規則。signalingState.ts も同様に追従）。
 */
export function nextRole(role: Role | null, message: ServerMessage): Role | null {
  if (message.type === 'joined') return message.role;
  if (message.type === 'peer-left' && role !== null) return 'host';
  return role;
}

/**
 * 通知（相手の退出など）を消すべきメッセージか。
 * WHY: host が抜けるとサーバは peer-left の直後に joined を再送するので、joined で無条件に消すと
 * 退出表示が一瞬で消える。joined で消すのは役割が初めて決まるとき（previousRole が null）だけにする。
 */
export function shouldClearNotice(previousRole: Role | null, message: ServerMessage): boolean {
  if (message.type === 'peer-joined') return true;
  return message.type === 'joined' && previousRole === null;
}

export function describeServerError(
  code: Extract<ServerMessage, { type: 'error' }>['code'],
): string {
  switch (code) {
    case 'room-full':
      return '満室です（このルームは 2 人までです）';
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
  /** 双方が録画 OK のときだけ true（matched で Worker が判定した値）。 */
  isRecordingAllowed: boolean;
}

export type CallEvent =
  | { type: 'server'; message: ServerMessage }
  | { type: 'connection-failed' }
  | { type: 'skip' }
  | { type: 'stop' };

/** 配列の順に実行すること（skip は leave → queue の順）。 */
export type CallEffect = 'send-leave' | 'send-queue' | 'release-peer';

export interface CallTransition {
  state: CallState;
  effects: CallEffect[];
}

/** 接続直後（queue はソケット open 時に signaling が送る）。 */
export const INITIAL_CALL_STATE: CallState = {
  phase: 'waiting',
  role: null,
  isRecordingAllowed: false,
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
        state: {
          phase: 'in-call',
          role: message.role,
          isRecordingAllowed: message.isRecordingAllowed,
        },
        effects: state.phase === 'in-call' ? ['release-peer'] : [],
      };
    case 'peer-left':
      if (state.phase !== 'in-call') return { state, effects: [] };
      return { state: WAITING_STATE, effects: ['release-peer', 'send-queue'] };
    default:
      return { state, effects: [] };
  }
}
