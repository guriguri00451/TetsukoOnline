import { describe, expect, it } from 'vitest';
import { createRoomsState, getPeerId, joinRoom, leaveRoom, type RoomsState } from './rooms';

function join(state: RoomsState, connectionId: string, room: string) {
  const result = joinRoom(state, connectionId, room);
  if (!result.ok) throw new Error(`join failed: ${result.reason}`);
  return result;
}

describe('joinRoom', () => {
  it('assigns host to the first connection in an empty room', () => {
    const result = join(createRoomsState(), 'a', 'room-1');

    expect(result.role).toBe('host');
    expect(result.peerId).toBeNull();
  });

  it('assigns guest to the second connection and reports the host as peer', () => {
    const first = join(createRoomsState(), 'a', 'room-1');

    const second = join(first.state, 'b', 'room-1');

    expect(second.role).toBe('guest');
    expect(second.peerId).toBe('a');
  });

  it('rejects the third connection with room-full', () => {
    const state = join(join(createRoomsState(), 'a', 'room-1').state, 'b', 'room-1').state;

    const third = joinRoom(state, 'c', 'room-1');

    expect(third.ok).toBe(false);
    expect(!third.ok && third.reason).toBe('room-full');
  });

  it('does not change state when a room is full', () => {
    const state = join(join(createRoomsState(), 'a', 'room-1').state, 'b', 'room-1').state;

    const third = joinRoom(state, 'c', 'room-1');

    expect(third.state).toBe(state);
  });

  it('rejects a second join from the same connection with already-joined', () => {
    const state = join(createRoomsState(), 'a', 'room-1').state;

    const again = joinRoom(state, 'a', 'room-2');

    expect(!again.ok && again.reason).toBe('already-joined');
  });

  it('rejects a second join to the same room from the same connection', () => {
    const state = join(createRoomsState(), 'a', 'room-1').state;

    const again = joinRoom(state, 'a', 'room-1');

    expect(!again.ok && again.reason).toBe('already-joined');
  });

  it('keeps rooms independent of each other', () => {
    const state = join(join(createRoomsState(), 'a', 'room-1').state, 'b', 'room-2').state;

    expect(getPeerId(state, 'a')).toBeNull();
    expect(getPeerId(state, 'b')).toBeNull();
  });

  it('gives host to the first connection of each room', () => {
    const first = join(createRoomsState(), 'a', 'room-1');

    const other = join(first.state, 'b', 'room-2');

    expect(other.role).toBe('host');
  });
});

describe('leaveRoom', () => {
  it('returns no peer when the connection never joined', () => {
    const state = createRoomsState();

    const result = leaveRoom(state, 'ghost');

    expect(result).toEqual({ state, peerId: null, promotedPeerId: null });
  });

  it('reports the remaining peer and promotes it to host when the host leaves', () => {
    const state = join(join(createRoomsState(), 'a', 'room-1').state, 'b', 'room-1').state;

    const result = leaveRoom(state, 'a');

    expect(result.peerId).toBe('b');
    expect(result.promotedPeerId).toBe('b');
  });

  it('makes a newcomer guest after the host left and the remaining one was promoted', () => {
    const state = join(join(createRoomsState(), 'a', 'room-1').state, 'b', 'room-1').state;
    const afterLeave = leaveRoom(state, 'a').state;

    const newcomer = join(afterLeave, 'c', 'room-1');

    expect(newcomer.role).toBe('guest');
    expect(newcomer.peerId).toBe('b');
  });

  it('reports the host as peer without promotion when the guest leaves', () => {
    const state = join(join(createRoomsState(), 'a', 'room-1').state, 'b', 'room-1').state;

    const result = leaveRoom(state, 'b');

    expect(result.peerId).toBe('a');
    expect(result.promotedPeerId).toBeNull();
  });

  it('lets a newcomer join as guest after the guest left', () => {
    const state = join(join(createRoomsState(), 'a', 'room-1').state, 'b', 'room-1').state;
    const afterLeave = leaveRoom(state, 'b').state;

    const newcomer = join(afterLeave, 'c', 'room-1');

    expect(newcomer.role).toBe('guest');
    expect(newcomer.peerId).toBe('a');
  });

  it('removes an emptied room so the next joiner becomes host', () => {
    const afterLeave = leaveRoom(join(createRoomsState(), 'a', 'room-1').state, 'a').state;

    const newcomer = join(afterLeave, 'b', 'room-1');

    expect(afterLeave.rooms.size).toBe(0);
    expect(newcomer.role).toBe('host');
  });

  it('allows a connection to join again after leaving', () => {
    const afterLeave = leaveRoom(join(createRoomsState(), 'a', 'room-1').state, 'a').state;

    const rejoin = joinRoom(afterLeave, 'a', 'room-2');

    expect(rejoin.ok).toBe(true);
  });

  it('does not affect other rooms', () => {
    const state = join(join(createRoomsState(), 'a', 'room-1').state, 'b', 'room-2').state;

    const result = leaveRoom(state, 'a');

    expect(result.peerId).toBeNull();
    expect(result.state.roomByConnection.get('b')).toBe('room-2');
  });
});
