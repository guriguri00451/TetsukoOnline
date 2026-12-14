export type Role = 'host' | 'guest';

type Seats = { host: string | null; guest: string | null };

export type RoomsState = {
  rooms: ReadonlyMap<string, Seats>;
  // 1 接続は 1 ルームだけ。二重 join の検出と leave 時の逆引きに使う
  roomByConnection: ReadonlyMap<string, string>;
};

export type JoinResult =
  | { ok: true; state: RoomsState; role: Role; peerId: string | null }
  | { ok: false; state: RoomsState; reason: 'room-full' | 'already-joined' };

export type LeaveResult = {
  state: RoomsState;
  peerId: string | null;
  // 退出したのが host だったとき、残った接続は host 席に繰り上がる。
  // クライアントは guest だと思っているので、呼び出し側が通知し直す必要がある
  promotedPeerId: string | null;
};

export const createRoomsState = (): RoomsState => ({
  rooms: new Map(),
  roomByConnection: new Map(),
});

export function joinRoom(state: RoomsState, connectionId: string, roomName: string): JoinResult {
  if (state.roomByConnection.has(connectionId)) {
    return { ok: false, state, reason: 'already-joined' };
  }

  const seats = state.rooms.get(roomName) ?? { host: null, guest: null };
  let role: Role;
  let peerId: string | null;
  let nextSeats: Seats;
  if (seats.host === null) {
    role = 'host';
    peerId = seats.guest;
    nextSeats = { ...seats, host: connectionId };
  } else if (seats.guest === null) {
    role = 'guest';
    peerId = seats.host;
    nextSeats = { ...seats, guest: connectionId };
  } else {
    return { ok: false, state, reason: 'room-full' };
  }

  return {
    ok: true,
    role,
    peerId,
    state: {
      rooms: new Map(state.rooms).set(roomName, nextSeats),
      roomByConnection: new Map(state.roomByConnection).set(connectionId, roomName),
    },
  };
}

export function leaveRoom(state: RoomsState, connectionId: string): LeaveResult {
  const roomName = state.roomByConnection.get(connectionId);
  const seats = roomName === undefined ? undefined : state.rooms.get(roomName);
  if (roomName === undefined || seats === undefined) {
    return { state, peerId: null, promotedPeerId: null };
  }

  const wasHost = seats.host === connectionId;
  const peerId = wasHost ? seats.guest : seats.host;
  const rooms = new Map(state.rooms);
  if (peerId === null) {
    rooms.delete(roomName);
  } else {
    // 残った人は常に host 席に置く（guest が抜けた場合は元々 host）
    rooms.set(roomName, { host: peerId, guest: null });
  }
  const roomByConnection = new Map(state.roomByConnection);
  roomByConnection.delete(connectionId);

  return {
    state: { rooms, roomByConnection },
    peerId,
    promotedPeerId: wasHost ? peerId : null,
  };
}

export const getPeerId = (state: RoomsState, connectionId: string): string | null => {
  const roomName = state.roomByConnection.get(connectionId);
  const seats = roomName === undefined ? undefined : state.rooms.get(roomName);
  if (!seats) return null;
  return seats.host === connectionId ? seats.guest : seats.host;
};
