import { describe, expect, it } from 'vitest';
import { matchPairs } from './matching';
import {
  applyMatches,
  connect,
  createLobbyState,
  diffSessionStatus,
  diffSpectatorLinks,
  disconnect,
  forwardSignal,
  leave,
  listWaiting,
  queue,
  runMatching,
  sessionStatus,
  watch,
  type LobbyState,
  type Transition,
} from './lobbyState';

const ICE = [{ urls: 'stun:example.test:3478' }];
const NOW = 1_000;

function connected(...ids: string[]): LobbyState {
  return ids.reduce((state, id) => connect(state, id), createLobbyState());
}

function queued(state: LobbyState, id: string, role: 'host' | 'guest') {
  return queue(state, id, role, NOW).state;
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
    const result = queue(connected('a'), 'a', 'host', NOW);
    expect(result.outgoing).toEqual([{ to: 'a', message: { type: 'queued' } }]);
  });

  it('is invalid-message when already waiting', () => {
    const state = queued(connected('a'), 'a', 'host');
    expect(queue(state, 'a', 'host', NOW).outgoing).toEqual([invalid('a')]);
  });

  it('is invalid-message when already paired', () => {
    expect(queue(pairedState(), 'a', 'host', NOW).outgoing).toEqual([invalid('a')]);
  });
});

describe('matching', () => {
  it('sends matched to both with opposite roles', () => {
    let state = queued(connected('a', 'b'), 'a', 'host');
    state = queued(state, 'b', 'guest');
    const { outgoing } = runMatching(state, NOW, ICE);
    expect(outgoing).toEqual([
      { to: 'a', message: { type: 'matched', role: 'host', iceServers: ICE } },
      { to: 'b', message: { type: 'matched', role: 'guest', iceServers: ICE } },
    ]);
  });

  it('does not match two hosts', () => {
    let state = queued(connected('a', 'b'), 'a', 'host');
    state = queued(state, 'b', 'host');
    expect(runMatching(state, NOW, ICE).outgoing).toEqual([]);
  });

  it('does not match a single waiting connection', () => {
    expect(runMatching(queued(connected('a'), 'a', 'host'), NOW, ICE).outgoing).toEqual([]);
  });
});

describe('leave', () => {
  it('notifies the peer with peer-left and remembers the previous peer', () => {
    const left = leave(pairedState(), 'a');
    expect(left.outgoing).toEqual([{ to: 'b', message: { type: 'peer-left' } }]);
    expect(left.state.get('a')).toEqual({
      status: 'idle',
      lastPeerId: 'b',
      role: 'host',
      session: null,
    });
    expect(left.state.get('b')).toEqual({
      status: 'idle',
      lastPeerId: 'a',
      role: 'guest',
      session: null,
    });
  });

  it('notifies nobody when leaving from the queue', () => {
    const state = queued(connected('a', 'b'), 'a', 'host');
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
    expect(result.state.get('b')).toEqual({
      status: 'idle',
      lastPeerId: 'a',
      role: 'guest',
      session: null,
    });
  });

  it('notifies nobody when a waiting connection disconnects', () => {
    const state = queued(connected('a'), 'a', 'host');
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
    state = queue(state, 'b', 'host', NOW + 500).state;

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

describe('queue with session', () => {
  it('rejects the same role in the same session with session-role-taken', () => {
    const first = queue(connected('a', 'b'), 'a', 'host', NOW, 's1').state;
    const result = queue(first, 'b', 'host', NOW, 's1');
    expect(result.outgoing).toEqual([
      { to: 'b', message: { type: 'error', code: 'session-role-taken' } },
    ]);
  });

  it('rejects the same role while the existing one is already paired', () => {
    let state = connected('a', 'b', 'c');
    state = queue(state, 'a', 'host', NOW, 's1').state;
    state = queue(state, 'b', 'guest', NOW, 's1').state;
    state = runMatching(state, NOW, ICE).state;
    expect(queue(state, 'c', 'guest', NOW, 's1').outgoing[0]?.message).toEqual({
      type: 'error',
      code: 'session-role-taken',
    });
  });

  it('allows the same role in a different session or the random queue', () => {
    let state = connected('a', 'b', 'c');
    state = queue(state, 'a', 'host', NOW, 's1').state;
    state = queue(state, 'b', 'host', NOW, 's2').state;
    expect(queue(state, 'c', 'host', NOW).outgoing).toEqual([
      { to: 'c', message: { type: 'queued' } },
    ]);
  });

  it('does not match session members with a random-queue waiter', () => {
    let state = connected('a', 'b');
    state = queue(state, 'a', 'host', NOW, 's1').state;
    state = queue(state, 'b', 'guest', NOW).state;
    expect(runMatching(state, NOW, ICE).outgoing).toEqual([]);
  });
});

describe('spectator', () => {
  const SDP = { sdp: 'v=0' };

  function sessionWithHost(): LobbyState {
    let state = connected('host', 'guest', 'viewer');
    state = queue(state, 'host', 'host', NOW, 's1').state;
    state = queue(state, 'guest', 'guest', NOW, 's1').state;
    return watch(state, 'viewer', 's1').state;
  }

  it('rejects a second spectator in the same session with session-spectator-taken', () => {
    const state = watch(connected('a', 'b'), 'a', 's1').state;
    expect(watch(state, 'b', 's1').outgoing).toEqual([
      { to: 'b', message: { type: 'error', code: 'session-spectator-taken' } },
    ]);
  });

  it('allows one spectator per session', () => {
    const state = watch(connected('a', 'b'), 'a', 's1').state;
    expect(watch(state, 'b', 's2').outgoing).toEqual([]);
  });

  it('rejects watch from a connection that already queued', () => {
    const state = queue(connected('a'), 'a', 'host', NOW, 's1').state;
    expect(watch(state, 'a', 's1').outgoing).toEqual([invalid('a')]);
  });

  it('forwards a spectator signal to the session host marked as from spectator', () => {
    const result = forwardSignal(sessionWithHost(), 'viewer', SDP);
    expect(result.outgoing).toEqual([
      { to: 'host', message: { type: 'signal', payload: SDP, from: 'spectator' } },
    ]);
  });

  it('forwards a host signal addressed to the spectator without a from field', () => {
    const result = forwardSignal(sessionWithHost(), 'host', SDP, 'spectator');
    expect(result.outgoing).toEqual([{ to: 'viewer', message: { type: 'signal', payload: SDP } }]);
  });

  it('keeps forwarding a host signal to the guest when no target is given', () => {
    const state = runMatching(sessionWithHost(), NOW, ICE).state;
    expect(forwardSignal(state, 'host', SDP).outgoing).toEqual([
      { to: 'guest', message: { type: 'signal', payload: SDP } },
    ]);
  });

  it('drops a spectator signal while the session has no host', () => {
    const state = watch(connected('viewer'), 'viewer', 's1').state;
    expect(forwardSignal(state, 'viewer', SDP).outgoing).toEqual([]);
  });

  it('reports seat status per role', () => {
    const matched = runMatching(sessionWithHost(), NOW, ICE).state;
    expect(sessionStatus(sessionWithHost(), 's1')).toEqual({ host: 'waiting', guest: 'waiting' });
    expect(sessionStatus(matched, 's1')).toEqual({ host: 'paired', guest: 'paired' });
    expect(sessionStatus(matched, 'other')).toEqual({ host: 'absent', guest: 'absent' });
  });

  it('sends session-status to the spectator when the pair forms and not when nothing changed', () => {
    const before = sessionWithHost();
    const after = runMatching(before, NOW, ICE).state;
    expect(diffSessionStatus(before, after)).toEqual([
      { to: 'viewer', message: { type: 'session-status', host: 'paired', guest: 'paired' } },
    ]);
    expect(diffSessionStatus(after, after)).toEqual([]);
  });

  it('keeps the host-spectator link while the host is idle between shows', () => {
    const paired = runMatching(sessionWithHost(), NOW, ICE).state;
    const afterPeerLeft = leave(paired, 'guest').state;
    const { created, removed } = diffSpectatorLinks(paired, afterPeerLeft);
    expect([created, removed]).toEqual([[], []]);
  });

  it('creates a link when the host queues after the spectator and removes it when the spectator leaves', () => {
    let state = connected('host', 'viewer');
    state = watch(state, 'viewer', 's1').state;
    const queued = queue(state, 'host', 'host', NOW, 's1').state;
    expect(diffSpectatorLinks(state, queued).created).toEqual([
      { hostId: 'host', spectatorId: 'viewer' },
    ]);
    const gone = disconnect(queued, 'viewer').state;
    expect(diffSpectatorLinks(queued, gone).removed).toEqual([
      { hostId: 'host', spectatorId: 'viewer' },
    ]);
  });

  it('does not affect the pair when the spectator disconnects', () => {
    const paired = runMatching(sessionWithHost(), NOW, ICE).state;
    const result = disconnect(paired, 'viewer');
    expect(result.outgoing).toEqual([]);
    expect(sessionStatus(result.state, 's1')).toEqual({ host: 'paired', guest: 'paired' });
  });
});
