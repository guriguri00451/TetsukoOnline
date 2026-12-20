import { describe, expect, it } from 'vitest';
import { matchPairs, RELAX_AFTER_MS, type Role, type Waiting } from './matching';

const NOW = 100_000;

function person(id: string, role: Role, overrides: Partial<Waiting> = {}): Waiting {
  return { id, role, enqueuedAtMs: NOW, lastPeerId: null, session: null, ...overrides };
}

describe('matchPairs', () => {
  it('returns an empty array when nobody is waiting', () => {
    expect(matchPairs([], NOW)).toEqual([]);
  });

  it('returns an empty array when only one person is waiting', () => {
    expect(matchPairs([person('a', 'host')], NOW)).toEqual([]);
  });

  it('pairs a host with a guest keeping their chosen roles', () => {
    expect(matchPairs([person('a', 'guest'), person('b', 'host')], NOW)).toEqual([
      { hostId: 'b', guestId: 'a' },
    ]);
  });

  it('does not pair two hosts even after a long wait', () => {
    const waiting = [person('a', 'host', { enqueuedAtMs: 0 }), person('b', 'host')];
    expect(matchPairs(waiting, NOW)).toEqual([]);
  });

  it('does not pair two guests', () => {
    expect(matchPairs([person('a', 'guest'), person('b', 'guest')], NOW)).toEqual([]);
  });

  it('pairs the earliest host with the earliest guest', () => {
    const waiting = [
      person('h-late', 'host', { enqueuedAtMs: NOW - 1_000 }),
      person('g-late', 'guest', { enqueuedAtMs: NOW - 1_000 }),
      person('h-early', 'host', { enqueuedAtMs: NOW - 5_000 }),
      person('g-early', 'guest', { enqueuedAtMs: NOW - 5_000 }),
    ];
    expect(matchPairs(waiting, NOW)).toEqual([
      { hostId: 'h-early', guestId: 'g-early' },
      { hostId: 'h-late', guestId: 'g-late' },
    ]);
  });

  it('leaves extra hosts waiting when guests run out', () => {
    const waiting = [
      person('h1', 'host', { enqueuedAtMs: NOW - 2 }),
      person('h2', 'host', { enqueuedAtMs: NOW - 1 }),
      person('g1', 'guest'),
    ];
    expect(matchPairs(waiting, NOW)).toEqual([{ hostId: 'h1', guestId: 'g1' }]);
  });

  it('skips the last peer and pairs with the next guest', () => {
    const waiting = [
      person('h', 'host', { lastPeerId: 'g1' }),
      person('g1', 'guest', { enqueuedAtMs: NOW - 1, lastPeerId: 'h' }),
      person('g2', 'guest'),
    ];
    expect(matchPairs(waiting, NOW)).toEqual([{ hostId: 'h', guestId: 'g2' }]);
  });

  it.each([
    { waitedMs: RELAX_AFTER_MS - 1, expected: [] },
    { waitedMs: RELAX_AFTER_MS, expected: [] },
    { waitedMs: RELAX_AFTER_MS + 1, expected: [{ hostId: 'h', guestId: 'g' }] },
  ])('re-pairs the last peer only after waiting $waitedMs ms', ({ waitedMs, expected }) => {
    const waiting = [
      person('h', 'host', { enqueuedAtMs: NOW - waitedMs, lastPeerId: 'g' }),
      person('g', 'guest', { lastPeerId: 'h' }),
    ];
    expect(matchPairs(waiting, NOW)).toEqual(expected);
  });
});

describe('matchPairs with session', () => {
  it('pairs a host and a guest in the same session', () => {
    const waiting = [
      person('a', 'host', { session: 's1' }),
      person('b', 'guest', { session: 's1' }),
    ];
    expect(matchPairs(waiting, NOW)).toEqual([{ hostId: 'a', guestId: 'b' }]);
  });

  it('does not pair across different sessions', () => {
    const waiting = [
      person('a', 'host', { session: 's1' }),
      person('b', 'guest', { session: 's2' }),
    ];
    expect(matchPairs(waiting, NOW)).toEqual([]);
  });

  it('does not pair a session member with someone in the random queue', () => {
    const waiting = [person('a', 'host', { session: 's1' }), person('b', 'guest')];
    expect(matchPairs(waiting, NOW)).toEqual([]);
  });

  it('pairs immediately with the previous peer inside a session', () => {
    const waiting = [
      person('a', 'host', { session: 's1', lastPeerId: 'b' }),
      person('b', 'guest', { session: 's1', lastPeerId: 'a' }),
    ];
    expect(matchPairs(waiting, NOW)).toEqual([{ hostId: 'a', guestId: 'b' }]);
  });

  it('keeps the previous-peer exclusion in the random queue', () => {
    const waiting = [
      person('a', 'host', { lastPeerId: 'b' }),
      person('b', 'guest', { lastPeerId: 'a' }),
    ];
    expect(matchPairs(waiting, NOW)).toEqual([]);
  });
});
