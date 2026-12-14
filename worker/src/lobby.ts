import { DurableObject } from 'cloudflare:workers';
import { parseClientMessage, type ServerMessage } from '@tetsuko/shared';
import { getIceServers } from './iceServers';
import {
  connect,
  createLobbyState,
  disconnect,
  forwardSignal,
  getStats,
  leave,
  queue,
  runMatching,
  type LobbyState,
  type Transition,
} from './lobbyState';

// ログには接続数・待機数・組数・マッチ数・エラーだけを出す。ルーム名と IP は出さない（TECH 9.5）
// 待機者がいる間はこの間隔でマッチングを回す（待ち時間で条件が緩むため、イベントが無くても再評価が要る）
const MATCH_INTERVAL_MS = 1_000;

export class Lobby extends DurableObject {
  // ハイバネーションを使わないのでメモリ上の状態が消えない前提（TECH 5.1）
  private sockets = new Map<string, WebSocket>();
  private state: LobbyState = createLobbyState();
  private matchTimer: ReturnType<typeof setInterval> | null = null;
  private matchCount = 0;

  override async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const connectionId = crypto.randomUUID();

    server.accept();
    this.sockets.set(connectionId, server);
    this.state = connect(this.state, connectionId);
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
    // 旧 join は M2 で廃止。スキーマ上は有効でも不正扱いにする
    if (!parsed.ok || parsed.message.type === 'join') {
      this.apply(this.reject(connectionId));
      return;
    }
    const message = parsed.message;

    switch (message.type) {
      case 'queue':
        this.apply(
          queue(this.state, connectionId, message.preference, message.isRecordingOk, Date.now()),
        );
        this.matchNow();
        return;
      case 'leave':
        this.apply(leave(this.state, connectionId));
        this.matchNow();
        return;
      case 'signal':
        this.apply(forwardSignal(this.state, connectionId, message.payload));
        return;
    }
  }

  private reject(connectionId: string): Transition {
    return {
      state: this.state,
      outgoing: [{ to: connectionId, message: { type: 'error', code: 'invalid-message' } }],
    };
  }

  private apply(transition: Transition): void {
    this.state = transition.state;
    for (const { to, message } of transition.outgoing) this.send(to, message);
  }

  private matchNow(): void {
    const result = runMatching(this.state, Date.now(), getIceServers());
    this.apply(result);
    const matched = result.outgoing.length / 2;
    if (matched > 0) {
      this.matchCount += matched;
      this.logStats('matched');
    }
    this.syncMatchTimer();
  }

  private syncMatchTimer(): void {
    const hasWaiting = getStats(this.state).waiting > 0;
    if (hasWaiting && this.matchTimer === null) {
      this.matchTimer = setInterval(() => this.matchNow(), MATCH_INTERVAL_MS);
    } else if (!hasWaiting && this.matchTimer !== null) {
      clearInterval(this.matchTimer);
      this.matchTimer = null;
    }
  }

  private handleClose(connectionId: string): void {
    if (!this.sockets.delete(connectionId)) return;
    this.apply(disconnect(this.state, connectionId));
    this.syncMatchTimer();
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
    const { connections, waiting, pairs } = getStats(this.state);
    console.log(
      `${event}: connections=${connections} waiting=${waiting} pairs=${pairs} matches=${this.matchCount}`,
    );
  }
}
