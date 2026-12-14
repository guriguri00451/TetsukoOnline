import {
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
  type SignalPayload,
} from '@tetsuko/shared';

export interface SignalingHandlers {
  onMessage: (message: ServerMessage) => void;
  /** 不正なメッセージや接続エラー。握りつぶさず理由を渡す。 */
  onError: (reason: string) => void;
  onClose: (info: { code: number; reason: string }) => void;
}

export interface Signaling {
  sendSignal: (payload: SignalPayload) => void;
  close: () => void;
}

/** 再接続はしない。切れたら onClose で上位に任せる。 */
export function connectSignaling(
  url: string,
  room: string,
  handlers: SignalingHandlers,
): Signaling {
  const socket = new WebSocket(url);

  const send = (message: ClientMessage): void => {
    if (socket.readyState !== WebSocket.OPEN) {
      handlers.onError(`cannot send ${message.type}: socket is not open`);
      return;
    }
    socket.send(JSON.stringify(message));
  };

  socket.addEventListener('open', () => send({ type: 'join', room }));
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
    sendSignal: (payload) => send({ type: 'signal', payload }),
    close: () => socket.close(),
  };
}
