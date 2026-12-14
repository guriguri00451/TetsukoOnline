import type { IceServer, ServerMessage, SignalPayload } from '@tetsuko/shared';
import { matchPairs, type Pair, type Preference, type Waiting } from './matching';

export type ClientPreference = 'host' | 'guest' | 'any';

// lastPeerId は「直前の相手」。スキップ直後の再マッチ防止に matching.ts へ渡す
type Idle = { status: 'idle'; lastPeerId: string | null };
type Queued = {
  status: 'waiting';
  preference: Preference;
  isRecordingOk: boolean;
  enqueuedAtMs: number;
  lastPeerId: string | null;
};
type Paired = {
  status: 'paired';
  peerId: string;
  isRecordingOk: boolean;
  lastPeerId: string | null;
};
export type Connection = Idle | Queued | Paired;

export type LobbyState = ReadonlyMap<string, Connection>;

export type Outgoing = { to: string; message: ServerMessage };

export type Transition = { state: LobbyState; outgoing: Outgoing[] };

export type LobbyStats = { connections: number; waiting: number; pairs: number };

const INVALID: ServerMessage = { type: 'error', code: 'invalid-message' };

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

function toMatchingPreference(preference: ClientPreference): Preference {
  // shared は 'any'、matching.ts は 'either'
  return preference === 'any' ? 'either' : preference;
}

export function queue(
  state: LobbyState,
  id: string,
  preference: ClientPreference,
  isRecordingOk: boolean,
  nowMs: number,
): Transition {
  const current = state.get(id);
  // 待機中・組あり中の再 queue は不正。未知の接続も弾く
  if (current?.status !== 'idle') return reject(state, id);
  return {
    state: withConnection(state, id, {
      status: 'waiting',
      preference: toMatchingPreference(preference),
      isRecordingOk,
      enqueuedAtMs: nowMs,
      lastPeerId: current.lastPeerId,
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
      preference: connection.preference,
      isRecordingOk: connection.isRecordingOk,
      enqueuedAtMs: connection.enqueuedAtMs,
      lastPeerId: connection.lastPeerId,
    });
  }
  return waiting;
}

// matchPairs の結果を状態に反映し、両者へ matched を送る。
// plannedWaiting は組を作ったときの待機一覧。await を挟んで leave → 再 queue された接続は
// enqueuedAtMs が変わるので、古い希望のままの組を捨てられる（次のマッチングで組み直される）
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
    const isRecordingAllowed = host.isRecordingOk && guest.isRecordingOk;
    next = withConnection(next, hostId, {
      status: 'paired',
      peerId: guestId,
      isRecordingOk: host.isRecordingOk,
      lastPeerId: host.lastPeerId,
    });
    next = withConnection(next, guestId, {
      status: 'paired',
      peerId: hostId,
      isRecordingOk: guest.isRecordingOk,
      lastPeerId: guest.lastPeerId,
    });
    outgoing.push(
      { to: hostId, message: { type: 'matched', role: 'host', isRecordingAllowed, iceServers } },
      { to: guestId, message: { type: 'matched', role: 'guest', isRecordingAllowed, iceServers } },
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
