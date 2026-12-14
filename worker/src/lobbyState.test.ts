import { describe, expect, it } from 'vitest';
import { matchPairs } from './matching';
import {
  applyMatches,
  connect,
  createLobbyState,
  disconnect,
  forwardSignal,
  leave,
  listWaiting,
  queue,
  runMatching,
  type LobbyState,
  type Transition,
} from './lobbyState';

const ICE = [{ urls: 'stun:example.test:3478' }];
const NOW = 1_000;

function connected(...ids: string[]): LobbyState {
  return ids.reduce((state, id) => connect(state, id), createLobbyState());
}

function queued(state: LobbyState, id: string, preference: 'host' | 'guest' | 'any', rec = true) {
  return queue(state, id, preference, rec, NOW).state;
}

function pairedState(): LobbyState {
  let state = connected('a', 'b');
  state = queued(state, 'a', 'host');
  state = queued(state, 'b', 'guest');
  return runMatching(state, NOW, ICE).state;
}

const invalid = (to: string) => ({ to, message: { type: 'error', code: 'invalid-message' } });

describe('queue', () => {
  it('returns queued when an idle connection queues', () => {
    const result = queue(connected('a'), 'a', 'any', true, NOW);
    expect(result.outgoing).toEqual([{ to: 'a', message: { type: 'queued' } }]);
  });

  it('is invalid-message when already waiting', () => {
    const state = queued(connected('a'), 'a', 'any');
    expect(queue(state, 'a', 'any', true, NOW).outgoing).toEqual([invalid('a')]);
  });

  it('is invalid-message when already paired', () => {
    expect(queue(pairedState(), 'a', 'any', true, NOW).outgoing).toEqual([invalid('a')]);
  });
});

describe('matching', () => {
  it('sends matched to both with opposite roles', () => {
    let state = queued(connected('a', 'b'), 'a', 'host');
    state = queued(state, 'b', 'guest');
    const { outgoing } = runMatching(state, NOW, ICE);
    expect(outgoing).toEqual([
      {
        to: 'a',
        message: { type: 'matched', role: 'host', isRecordingAllowed: true, iceServers: ICE },
      },
      {
        to: 'b',
        message: { type: 'matched', role: 'guest', isRecordingAllowed: true, iceServers: ICE },
      },
    ]);
  });

  it('disallows recording unless both agree', () => {
    let state = queued(connected('a', 'b'), 'a', 'any', true);
    state = queued(state, 'b', 'any', false);
    const { outgoing } = runMatching(state, NOW + 11_000, ICE);
    expect(outgoing.map((o) => o.message)).toEqual([
      expect.objectContaining({ isRecordingAllowed: false }),
      expect.objectContaining({ isRecordingAllowed: false }),
    ]);
  });

  it('does not match a single waiting connection', () => {
    expect(runMatching(queued(connected('a'), 'a', 'any'), NOW, ICE).outgoing).toEqual([]);
  });
});

describe('leave', () => {
  it('notifies the peer with peer-left and remembers the previous peer', () => {
    const left = leave(pairedState(), 'a');
    expect(left.outgoing).toEqual([{ to: 'b', message: { type: 'peer-left' } }]);
    expect(left.state.get('a')).toEqual({ status: 'idle', lastPeerId: 'b' });
    expect(left.state.get('b')).toEqual({ status: 'idle', lastPeerId: 'a' });
  });

  it('notifies nobody when leaving from the queue', () => {
    const state = queued(connected('a', 'b'), 'a', 'any');
    const left = leave(state, 'a');
    expect(left.outgoing).toEqual([]);
    expect(left.state.get('a')?.status).toBe('idle');
  });
});

describe('disconnect', () => {
  it('notifies the peer and removes the connection', () => {
    const result = disconnect(pairedState(), 'a');
    expect(result.outgoing).toEqual([{ to: 'b', message: { type: 'peer-left' } }]);
    expect(result.state.has('a')).toBe(false);
    expect(result.state.get('b')).toEqual({ status: 'idle', lastPeerId: 'a' });
  });

  it('notifies nobody when a waiting connection disconnects', () => {
    const state = queued(connected('a'), 'a', 'any');
    expect(disconnect(state, 'a').outgoing).toEqual([]);
  });
});

describe('signal', () => {
  const payload = { sdp: 'v=0' };

  it('forwards only to the paired peer', () => {
    const result: Transition = forwardSignal(pairedState(), 'a', payload);
    expect(result.outgoing).toEqual([{ to: 'b', message: { type: 'signal', payload } }]);
  });

  it('is invalid-message when not paired', () => {
    expect(forwardSignal(connected('a'), 'a', payload).outgoing).toEqual([invalid('a')]);
  });
});

describe('applyMatches with a planned snapshot', () => {
  it('discards a pair when a member left and re-queued after the pair was planned', () => {
    let state = queued(connected('a', 'b'), 'a', 'host');
    state = queued(state, 'b', 'guest');
    const planned = listWaiting(state);
    const pairs = matchPairs(planned, NOW);
    state = leave(state, 'b').state;
    state = queue(state, 'b', 'host', true, NOW + 500).state;

    const result = applyMatches(state, pairs, ICE, planned);

    expect(result.outgoing).toEqual([]);
  });

  it('applies the pair when nobody changed since planning', () => {
    let state = queued(connected('a', 'b'), 'a', 'host');
    state = queued(state, 'b', 'guest');
    const planned = listWaiting(state);

    const result = applyMatches(state, matchPairs(planned, NOW), ICE, planned);

    expect(result.outgoing).toHaveLength(2);
  });
});
