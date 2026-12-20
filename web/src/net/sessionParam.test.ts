import { describe, expect, it } from 'vitest';
import { buildJoinUrl, isWatchMode, parseRoleParam, parseSessionParam } from './sessionParam';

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

describe('parseRoleParam', () => {
  it.each(['host', 'guest'] as const)('reads %s', (role) => {
    expect(parseRoleParam(`?session=a&role=${role}`)).toBe(role);
  });

  it.each(['', '?role=', '?role=admin', '?role=HOST', '?role=host,guest'])(
    'ignores %s and falls back to choosing a role',
    (search) => {
      expect(parseRoleParam(search)).toBeNull();
    },
  );
});

describe('buildJoinUrl', () => {
  it('builds a host url from the origin and session', () => {
    expect(buildJoinUrl('https://tetsuko.example', 'Booth-01', 'host')).toBe(
      'https://tetsuko.example/?session=Booth-01&role=host',
    );
  });

  it('builds a guest url and drops any path or query of the current page', () => {
    expect(buildJoinUrl('http://localhost:5173', 'a1', 'guest')).toBe(
      'http://localhost:5173/?session=a1&role=guest',
    );
  });

  it('builds a url that parses back to the same session and role', () => {
    const url = new URL(buildJoinUrl('https://tetsuko.example', 'x-1', 'guest'));
    expect(parseSessionParam(url.search)).toEqual({ kind: 'session', session: 'x-1' });
    expect(parseRoleParam(url.search)).toBe('guest');
  });
});
