import type { IceServer, ServerMessage, SignalPayload } from '@tetsuko/shared';
import { matchPairs, type Pair, type Role, type Waiting } from './matching';

// lastPeerId は「直前の相手」。スキップ直後の再マッチ防止に matching.ts へ渡す
type Idle = { status: 'idle'; lastPeerId: string | null };
type Queued = {
  status: 'waiting';
  role: Role;
  enqueuedAtMs: number;
  lastPeerId: string | null;
  session: string | null;
};
type Paired = {
  status: 'paired';
  // 役割とセッションは「同じセッションの同じ役割は 1 人だけ」の判定用
  role: Role;
  session: string | null;
  peerId: string;
  lastPeerId: string | null;
};
export type Connection = Idle | Queued | Paired;

export type LobbyState = ReadonlyMap<string, Connection>;

export type Outgoing = { to: string; message: ServerMessage };

export type Transition = { state: LobbyState; outgoing: Outgoing[] };

export type LobbyStats = { connections: number; waiting: number; pairs: number };

const INVALID: ServerMessage = { type: 'error', code: 'invalid-message' };
const ROLE_TAKEN: ServerMessage = { type: 'error', code: 'session-role-taken' };

export function createLobbyState(): LobbyState {
  return new Map();
}

function withConnection(state: LobbyState, id: string, connection: Connection): LobbyState {
  return new Map(state).set(id, connection);
}

function reject(state: LobbyState, id: string): Transition {
  return { state, outgoing: [{ to: id, message: INVALID }] };
}

export function connect(state: LobbyState, id: string): LobbyState {
  return withConnection(state, id, { status: 'idle', lastPeerId: null });
}

function isRoleTaken(state: LobbyState, id: string, role: Role, session: string): boolean {
  for (const [otherId, other] of state) {
    if (otherId === id || other.status === 'idle') continue;
    if (other.session === session && other.role === role) return true;
  }
  return false;
}

export function queue(
  state: LobbyState,
  id: string,
  role: Role,
  nowMs: number,
  session: string | null = null,
): Transition {
  const current = state.get(id);
  // 待機中・組あり中の再 queue は不正。未知の接続も弾く
  if (current?.status !== 'idle') return reject(state, id);
  if (session !== null && isRoleTaken(state, id, role, session)) {
    return { state, outgoing: [{ to: id, message: ROLE_TAKEN }] };
  }
  return {
    state: withConnection(state, id, {
      status: 'waiting',
      role,
      enqueuedAtMs: nowMs,
      lastPeerId: current.lastPeerId,
      session,
    }),
    outgoing: [{ to: id, message: { type: 'queued' } }],
  };
}

// 組があれば相手を idle に戻して peer-left を送る。相手は待機に戻さない（クライアントが queue を送り直す）
function releasePeer(state: LobbyState, id: string, peerId: string): Transition {
  const peer = state.get(peerId);
  if (peer?.status !== 'paired' || peer.peerId !== id) return { state, outgoing: [] };
  return {
    state: withConnection(state, peerId, { status: 'idle', lastPeerId: id }),
    outgoing: [{ to: peerId, message: { type: 'peer-left' } }],
  };
}

export function leave(state: LobbyState, id: string): Transition {
  const current = state.get(id);
  if (current === undefined) return reject(state, id);
  if (current.status === 'idle') return { state, outgoing: [] };
  if (current.status === 'waiting') {
    return {
      state: withConnection(state, id, { status: 'idle', lastPeerId: current.lastPeerId }),
      outgoing: [],
    };
  }
  const released = releasePeer(state, id, current.peerId);
  return {
    state: withConnection(released.state, id, { status: 'idle', lastPeerId: current.peerId }),
    outgoing: released.outgoing,
  };
}

export function disconnect(state: LobbyState, id: string): Transition {
  const current = state.get(id);
  if (current === undefined) return { state, outgoing: [] };
  const released =
    current.status === 'paired' ? releasePeer(state, id, current.peerId) : { state, outgoing: [] };
  const next = new Map(released.state);
  next.delete(id);
  return { state: next, outgoing: released.outgoing };
}

export function forwardSignal(state: LobbyState, id: string, payload: SignalPayload): Transition {
  const current = state.get(id);
  if (current?.status !== 'paired') return reject(state, id);
  return { state, outgoing: [{ to: current.peerId, message: { type: 'signal', payload } }] };
}

export function listWaiting(state: LobbyState): Waiting[] {
  const waiting: Waiting[] = [];
  for (const [id, connection] of state) {
    if (connection.status !== 'waiting') continue;
    waiting.push({
      id,
      role: connection.role,
      enqueuedAtMs: connection.enqueuedAtMs,
      lastPeerId: connection.lastPeerId,
      session: connection.session,
    });
  }
  return waiting;
}

// matchPairs の結果を状態に反映し、両者へ matched を送る。
// plannedWaiting は組を作ったときの待機一覧。await を挟んで leave → 再 queue された接続は
// enqueuedAtMs が変わるので、古い役割のままの組を捨てられる（次のマッチングで組み直される）
export function applyMatches(
  state: LobbyState,
  pairs: readonly Pair[],
  iceServers: IceServer[],
  plannedWaiting?: readonly Waiting[],
): Transition {
  let next = state;
  const outgoing: Outgoing[] = [];
  const plannedEnqueuedAt = new Map(plannedWaiting?.map((w) => [w.id, w.enqueuedAtMs]));
  const isUnchanged = (id: string, enqueuedAtMs: number): boolean =>
    plannedWaiting === undefined || plannedEnqueuedAt.get(id) === enqueuedAtMs;
  for (const { hostId, guestId } of pairs) {
    const host = next.get(hostId);
    const guest = next.get(guestId);
    if (host?.status !== 'waiting' || guest?.status !== 'waiting') continue;
    if (!isUnchanged(hostId, host.enqueuedAtMs) || !isUnchanged(guestId, guest.enqueuedAtMs)) {
      continue;
    }
    next = withConnection(next, hostId, {
      status: 'paired',
      role: 'host',
      session: host.session,
      peerId: guestId,
      lastPeerId: host.lastPeerId,
    });
    next = withConnection(next, guestId, {
      status: 'paired',
      role: 'guest',
      session: guest.session,
      peerId: hostId,
      lastPeerId: guest.lastPeerId,
    });
    outgoing.push(
      { to: hostId, message: { type: 'matched', role: 'host', iceServers } },
      { to: guestId, message: { type: 'matched', role: 'guest', iceServers } },
    );
  }
  return { state: next, outgoing };
}

export function runMatching(state: LobbyState, nowMs: number, iceServers: IceServer[]): Transition {
  return applyMatches(state, matchPairs(listWaiting(state), nowMs), iceServers);
}

export function getStats(state: LobbyState): LobbyStats {
  let waiting = 0;
  let paired = 0;
  for (const connection of state.values()) {
    if (connection.status === 'waiting') waiting += 1;
    else if (connection.status === 'paired') paired += 1;
  }
  return { connections: state.size, waiting, pairs: paired / 2 };
}
