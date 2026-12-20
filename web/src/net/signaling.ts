import {
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
  type SignalPayload,
} from '@tetsuko/shared';

const SIGNALING_PATH = '/ws';

export function buildSignalingUrl(): string {
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${window.location.host}${SIGNALING_PATH}`;
}

export interface SignalingHandlers {
  onMessage: (message: ServerMessage) => void;
  /** 不正なメッセージや接続エラー。握りつぶさず理由を渡す。 */
  onError: (reason: string) => void;
  onClose: (info: { code: number; reason: string }) => void;
}

export interface Signaling {
  /** to を省くと組の相手へ。'spectator' は司会が観戦者へ送るとき */
  sendSignal: (payload: SignalPayload, to?: 'spectator') => void;
  close: () => void;
}

type QueueMessage = Extract<ClientMessage, { type: 'queue' }>;
export type QueueRequest = Pick<QueueMessage, 'role' | 'session'>;

export interface QueueSignaling extends Signaling {
  /** 待機キューに入り直す（スキップ・相手の退出のあと）。同じ role を送る。 */
  requeue: () => void;
  leave: () => void;
}

/** 接続したら `queue` を送る。再接続はしない。切れたら onClose で上位に任せる。 */
export function connectQueueSignaling(
  url: string,
  request: QueueRequest,
  handlers: SignalingHandlers,
): QueueSignaling {
  const queueMessage: ClientMessage = { type: 'queue', ...request };
  const signaling = openSocket(url, queueMessage, handlers);
  return {
    ...signaling,
    requeue: () => signaling.sendMessage(queueMessage),
    leave: () => signaling.sendMessage({ type: 'leave' }),
  };
}

/** 観戦者として接続する。接続したら `watch` を送る。再接続は上位が新しく呼び直す */
export function connectWatchSignaling(
  url: string,
  session: string,
  handlers: SignalingHandlers,
): Signaling {
  return openSocket(url, { type: 'watch', session }, handlers);
}

function openSocket(
  url: string,
  firstMessage: ClientMessage,
  handlers: SignalingHandlers,
): Signaling & { sendMessage: (message: ClientMessage) => void } {
  const socket = new WebSocket(url);

  const send = (message: ClientMessage): void => {
    if (socket.readyState !== WebSocket.OPEN) {
      handlers.onError(`cannot send ${message.type}: socket is not open`);
      return;
    }
    socket.send(JSON.stringify(message));
  };

  socket.addEventListener('open', () => send(firstMessage));
  socket.addEventListener('message', (event: MessageEvent<unknown>) => {
    const result = parseServerMessage(event.data);
    if (result.ok) handlers.onMessage(result.message);
    else handlers.onError(`invalid server message: ${result.reason}`);
  });
  socket.addEventListener('error', () => handlers.onError('websocket error'));
  socket.addEventListener('close', (event) =>
    handlers.onClose({ code: event.code, reason: event.reason }),
  );

  return {
    sendSignal: (payload, to) =>
      send(to === undefined ? { type: 'signal', payload } : { type: 'signal', payload, to }),
    sendMessage: send,
    close: () => socket.close(),
  };
}
