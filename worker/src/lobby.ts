import { DurableObject } from 'cloudflare:workers';
import { parseClientMessage, type ServerMessage } from '@tetsuko/shared';
import { createRoomsState, getPeerId, joinRoom, leaveRoom, type RoomsState } from './rooms';

// ログには接続数・ルーム数・エラーだけを出す。ルーム名と IP は出さない（TECH 9.5）
export class Lobby extends DurableObject {
  // ハイバネーションを使わないのでメモリ上の状態が消えない前提（TECH 5.1）
  private sockets = new Map<string, WebSocket>();
  private rooms: RoomsState = createRoomsState();

  override async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const connectionId = crypto.randomUUID();

    server.accept();
    this.sockets.set(connectionId, server);
    this.logStats('connected');

    server.addEventListener('message', (event) => this.handleMessage(connectionId, event.data));
    server.addEventListener('close', () => this.handleClose(connectionId));
    server.addEventListener('error', () => {
      console.error('websocket error');
      this.handleClose(connectionId);
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private handleMessage(connectionId: string, raw: unknown): void {
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      this.send(connectionId, { type: 'error', code: 'invalid-message' });
      return;
    }
    const message = parsed.message;

    if (message.type === 'join') {
      const result = joinRoom(this.rooms, connectionId, message.room);
      if (!result.ok) {
        // 二重 join は不正なメッセージ扱い
        this.send(connectionId, {
          type: 'error',
          code: result.reason === 'room-full' ? 'room-full' : 'invalid-message',
        });
        return;
      }
      this.rooms = result.state;
      this.send(connectionId, { type: 'joined', role: result.role });
      if (result.peerId !== null) this.send(result.peerId, { type: 'peer-joined' });
      this.logStats('joined');
      return;
    }

    // TODO(T-203): queue / leave は未対応。T-203 で実装するまでは不正扱い
    if (message.type !== 'signal') {
      this.send(connectionId, { type: 'error', code: 'invalid-message' });
      return;
    }

    // join 前の signal は相手がいないので不正扱い。相手が未着のときも黙って捨てる
    const peerId = getPeerId(this.rooms, connectionId);
    if (peerId === null) {
      if (!this.rooms.roomByConnection.has(connectionId)) {
        this.send(connectionId, { type: 'error', code: 'invalid-message' });
      }
      return;
    }
    this.send(peerId, { type: 'signal', payload: message.payload });
  }

  private handleClose(connectionId: string): void {
    if (!this.sockets.delete(connectionId)) return;
    const left = leaveRoom(this.rooms, connectionId);
    this.rooms = left.state;
    if (left.peerId !== null) {
      this.send(left.peerId, { type: 'peer-left' });
      // 残った人は host 席に繰り上がるので、クライアントにも役割を伝え直す
      if (left.promotedPeerId !== null) {
        this.send(left.promotedPeerId, { type: 'joined', role: 'host' });
      }
    }
    this.logStats('disconnected');
  }

  private send(connectionId: string, message: ServerMessage): void {
    try {
      this.sockets.get(connectionId)?.send(JSON.stringify(message));
    } catch {
      console.error('failed to send message');
    }
  }

  private logStats(event: string): void {
    console.log(`${event}: connections=${this.sockets.size} rooms=${this.rooms.rooms.size}`);
  }
}
