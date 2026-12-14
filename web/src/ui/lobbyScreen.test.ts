import { describe, expect, it } from 'vitest';
import { parseLobbyRole, waitingMessage } from './lobbyScreen';

describe('parseLobbyRole', () => {
  it.each(['host', 'guest'] as const)('returns %s as is', (role) => {
    expect(parseLobbyRole(role)).toBe(role);
  });

  it.each(['any', '', null, undefined])('returns null for %s', (value) => {
    expect(parseLobbyRole(value)).toBeNull();
  });
});

describe('waitingMessage', () => {
  it('host waits for a guest', () => {
    expect(waitingMessage('host')).toBe('ゲストを探しています…');
  });

  it('guest waits for the fixed host name', () => {
    expect(waitingMessage('guest')).toBe('徹子を探しています…');
  });
});
