import { describe, expect, it } from 'vitest';
import { isWatchMode, parseSessionParam } from './sessionParam';

describe('parseSessionParam', () => {
  it('returns none when session is not specified', () => {
    expect(parseSessionParam('?poseDelay=100')).toEqual({ kind: 'none' });
  });

  it('returns the session for alphanumerics and hyphens', () => {
    expect(parseSessionParam('?session=Booth-01')).toEqual({
      kind: 'session',
      session: 'Booth-01',
    });
  });

  it.each(['?session=', `?session=${'a'.repeat(33)}`, '?session=a_b', '?session=a%20b'])(
    'returns invalid for %s without falling back to random match',
    (search) => {
      expect(parseSessionParam(search)).toEqual({ kind: 'invalid' });
    },
  );
});

describe('isWatchMode', () => {
  it.each(['?session=a&watch', '?watch=1', '?watch='])('is true for %s', (search) => {
    expect(isWatchMode(search)).toBe(true);
  });

  it.each(['', '?session=a', '?watching=1'])('is false for %s', (search) => {
    expect(isWatchMode(search)).toBe(false);
  });
});
