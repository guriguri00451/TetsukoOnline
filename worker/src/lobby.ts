import { DurableObject } from 'cloudflare:workers';
import { parseClientMessage, type ServerMessage } from '@tetsuko/shared';
import type { Env } from './index';
import {
  canAcceptConnection,
  CLOSE_CODE_POLICY_VIOLATION,
  createConnectionLimitState,
  recordInvalidMessage,
  recordMessage,
  type ConnectionLimitState,
  type LimitResult,
} from './limits';
import { matchPairs } from './matching';
import { getIceServers } from './turn';
import {
  applyMatches,
  connect,
  createLobbyState,
  diffSessionStatus,
  diffSpectatorLinks,
  disconnect,
  forwardSignal,
  getStats,
  hasSpectatorLink,
  leave,
  listWaiting,
  queue,
  watch,
  type LobbyState,
  type SpectatorLink,
  type Transition,
} from './lobbyState';

// ログには接続数・待機数・組数・マッチ数・エラーだけを出す。ルーム名と IP は出さない（TECH 9.5）
// 待機者がいる間はこの間隔でマッチングを回す（待ち時間で条件が緩むため、イベントが無くても再評価が要る）
const MATCH_INTERVAL_MS = 1_000;

export class Lobby extends DurableObject<Env> {
  // ハイバネーションを使わないのでメモリ上の状態が消えない前提（TECH 5.1）
  private sockets = new Map<string, WebSocket>();
  // 接続ごとのレート・不正メッセージ状態。handleClose で必ず消す
  private limits = new Map<string, ConnectionLimitState>();
  private state: LobbyState = createLobbyState();
  private matchTimer: ReturnType<typeof setInterval> | null = null;
  private matchCount = 0;
  // TURN 発行の await 中に別の matchNow が走ると同じ組へ二重に発行してしまうため直列化する
  private isMatching = false;
  private shouldRematch = false;

  override async fetch(): Promise<Response> {
    if (!canAcceptConnection(this.sockets.size)) {
      console.warn(`rejecting connection: capacity connections=${this.sockets.size}`);
      return new Response('Service Unavailable', { status: 503 });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const connectionId = crypto.randomUUID();

    server.accept();
    this.sockets.set(connectionId, server);
    this.limits.set(connectionId, createConnectionLimitState(Date.now()));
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
    const limitState = this.limits.get(connectionId);
    if (!limitState) return;
    const rate = recordMessage(limitState, Date.now());
    this.limits.set(connectionId, rate.state);
    if (rate.shouldClose) {
      this.closeForViolation(connectionId, 'rate limit');
      return;
    }

    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      this.apply(this.reject(connectionId));
      const invalid: LimitResult = recordInvalidMessage(rate.state);
      this.limits.set(connectionId, invalid.state);
      if (invalid.shouldClose) this.closeForViolation(connectionId, 'too many invalid messages');
      return;
    }
    const message = parsed.message;

    switch (message.type) {
      case 'queue':
        this.apply(
          queue(this.state, connectionId, message.role, Date.now(), message.session ?? null),
        );
        this.matchNow();
        return;
      case 'watch':
        this.apply(watch(this.state, connectionId, message.session));
        return;
      case 'leave':
        this.apply(leave(this.state, connectionId));
        this.matchNow();
        return;
      case 'signal':
        this.apply(forwardSignal(this.state, connectionId, message.payload, message.to));
        return;
    }
  }

  private closeForViolation(connectionId: string, reason: string): void {
    console.warn(`closing connection: ${reason}`);
    const socket = this.sockets.get(connectionId);
    // close イベントが来ない場合でも状態を残さないよう、ここでも後始末する（handleClose は冪等）
    try {
      socket?.close(CLOSE_CODE_POLICY_VIOLATION, reason);
    } catch {
      console.error('failed to close websocket');
    }
    this.handleClose(connectionId);
  }

  private reject(connectionId: string): Transition {
    return {
      state: this.state,
      outgoing: [{ to: connectionId, message: { type: 'error', code: 'invalid-message' } }],
    };
  }

  private apply(transition: Transition): void {
    const previous = this.state;
    this.state = transition.state;
    for (const { to, message } of transition.outgoing) this.send(to, message);
    this.notifySpectators(previous, transition.state);
  }

  // 観戦者への状態通知と、司会と観戦者のつながりの増減（観戦者がいても番組の進行には影響させない）
  private notifySpectators(previous: LobbyState, next: LobbyState): void {
    for (const { to, message } of diffSessionStatus(previous, next)) this.send(to, message);
    const { created, removed } = diffSpectatorLinks(previous, next);
    // 司会が切断して消えたつながりには送り先がいない
    for (const { hostId } of removed) {
      if (next.has(hostId)) this.send(hostId, { type: 'spectator-left' });
    }
    if (created.length > 0) void this.announceLinks(created);
  }

  // TURN の発行を待つ間に状態が変わりうるので、送る直前につながりが残っているか確かめる。
  // 観戦者へ先に送る：司会の offer が届く前に iceServers を持たせるため
  private async announceLinks(links: SpectatorLink[]): Promise<void> {
    try {
      const iceServers = await getIceServers(this.env);
      for (const { hostId, spectatorId } of links) {
        if (!hasSpectatorLink(this.state, { hostId, spectatorId })) continue;
        this.send(spectatorId, { type: 'watching', iceServers });
        this.send(hostId, { type: 'spectator-joined', iceServers });
      }
    } catch {
      console.error('announcing spectator links failed');
    }
  }

  private matchNow(): void {
    void this.runMatchingLoop();
  }

  private async runMatchingLoop(): Promise<void> {
    if (this.isMatching) {
      this.shouldRematch = true;
      return;
    }
    this.isMatching = true;
    try {
      do {
        this.shouldRematch = false;
        await this.matchOnce();
      } while (this.shouldRematch);
    } catch {
      console.error('matching failed');
    } finally {
      this.isMatching = false;
      this.syncMatchTimer();
    }
  }

  private async matchOnce(): Promise<void> {
    const waiting = listWaiting(this.state);
    const pairs = matchPairs(waiting, Date.now());
    if (pairs.length === 0) return;
    // 発行は 1 回だけ行い全ての組で使い回す（組ごとに直列で待つと API が遅いとき他の組が止まるため）。
    // await 中に leave / 再 queue された接続を含む組は applyMatches が捨てる
    const iceServers = await getIceServers(this.env);
    const result = applyMatches(this.state, pairs, iceServers, waiting);
    this.apply(result);
    const matched = result.outgoing.length / 2;
    if (matched > 0) {
      this.matchCount += matched;
      this.logStats('matched');
    }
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
    this.limits.delete(connectionId);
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
