import { describe, expect, it } from 'vitest';
import { matchPairs, RELAX_AFTER_MS, type Preference, type Waiting } from './matching';

const NOW = 100_000;

function person(id: string, preference: Preference, overrides: Partial<Waiting> = {}): Waiting {
  return {
    id,
    preference,
    isRecordingOk: true,
    enqueuedAtMs: NOW,
    lastPeerId: null,
    ...overrides,
  };
}

describe('matchPairs', () => {
  it('returns an empty array when nobody is waiting', () => {
    expect(matchPairs([], NOW)).toEqual([]);
  });

  it('returns an empty array when only one person is waiting', () => {
    expect(matchPairs([person('a', 'host')], NOW)).toEqual([]);
  });

  it('pairs a host-preferring person with a guest-preferring person', () => {
    expect(matchPairs([person('a', 'guest'), person('b', 'host')], NOW)).toEqual([
      { hostId: 'b', guestId: 'a' },
    ]);
  });

  it('does not pair two host-preferring people', () => {
    expect(matchPairs([person('a', 'host'), person('b', 'host')], NOW)).toEqual([]);
  });

  it('does not pair two guest-preferring people', () => {
    expect(matchPairs([person('a', 'guest'), person('b', 'guest')], NOW)).toEqual([]);
  });

  it('prefers the higher-scoring pair among three or more people', () => {
    const waiting = [person('either', 'either'), person('host', 'host'), person('guest', 'guest')];
    expect(matchPairs(waiting, NOW)).toEqual([{ hostId: 'host', guestId: 'guest' }]);
  });

  it('gives an either-preferring person the opposite of the partner preference', () => {
    expect(matchPairs([person('a', 'either'), person('b', 'host')], NOW)).toEqual([
      { hostId: 'b', guestId: 'a' },
    ]);
    expect(matchPairs([person('a', 'either'), person('b', 'guest')], NOW)).toEqual([
      { hostId: 'a', guestId: 'b' },
    ]);
  });

  it('makes whoever waited longer the host when both prefer either', () => {
    const waiting = [
      person('late', 'either', { enqueuedAtMs: NOW - 100 }),
      person('early', 'either', { enqueuedAtMs: NOW - 500 }),
    ];
    expect(matchPairs(waiting, NOW)).toEqual([{ hostId: 'early', guestId: 'late' }]);
  });

  it('prefers the pair containing the longer-waiting person on equal scores', () => {
    const waiting = [
      person('guest-new', 'guest', { enqueuedAtMs: NOW - 10 }),
      person('guest-old', 'guest', { enqueuedAtMs: NOW - 5000 }),
      person('host', 'host', { enqueuedAtMs: NOW - 10 }),
    ];
    expect(matchPairs(waiting, NOW)).toEqual([{ hostId: 'host', guestId: 'guest-old' }]);
  });

  describe('recording mismatch', () => {
    const pairAtWait = (waitMs: number) =>
      matchPairs(
        [
          person('a', 'host', { enqueuedAtMs: NOW - waitMs }),
          person('b', 'guest', { isRecordingOk: false }),
        ],
        NOW,
      );

    it('does not pair at exactly 9999ms of waiting', () => {
      expect(pairAtWait(RELAX_AFTER_MS - 1)).toEqual([]);
    });

    it('does not pair at exactly 10000ms of waiting', () => {
      expect(pairAtWait(RELAX_AFTER_MS)).toEqual([]);
    });

    it('pairs at 10001ms of waiting', () => {
      expect(pairAtWait(RELAX_AFTER_MS + 1)).toEqual([{ hostId: 'a', guestId: 'b' }]);
    });

    it('prefers a recording-matching partner over a mismatching one even after the limit', () => {
      const waiting = [
        person('host', 'host', { enqueuedAtMs: NOW - 20_000 }),
        person('guest-ng', 'guest', { isRecordingOk: false }),
        person('guest-ok', 'guest'),
      ];
      expect(matchPairs(waiting, NOW)).toEqual([{ hostId: 'host', guestId: 'guest-ok' }]);
    });
  });

  describe('last peer exclusion', () => {
    const pairAtWait = (waitMs: number) =>
      matchPairs(
        [
          person('a', 'host', { enqueuedAtMs: NOW - waitMs, lastPeerId: 'b' }),
          person('b', 'guest'),
        ],
        NOW,
      );

    it('does not pair with the previous peer within 10 seconds', () => {
      expect(pairAtWait(RELAX_AFTER_MS)).toEqual([]);
    });

    it('allows pairing with the previous peer after 10 seconds', () => {
      expect(pairAtWait(RELAX_AFTER_MS + 1)).toEqual([{ hostId: 'a', guestId: 'b' }]);
    });

    it('excludes the previous peer when only the other side remembers it', () => {
      const waiting = [person('a', 'host'), person('b', 'guest', { lastPeerId: 'a' })];
      expect(matchPairs(waiting, NOW)).toEqual([]);
    });

    it('matches with someone else instead of the previous peer', () => {
      const waiting = [
        person('a', 'host', { lastPeerId: 'b' }),
        person('b', 'guest'),
        person('c', 'guest'),
      ];
      expect(matchPairs(waiting, NOW)).toEqual([{ hostId: 'a', guestId: 'c' }]);
    });
  });
});
