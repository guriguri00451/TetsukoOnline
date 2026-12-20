import { describe, expect, it } from 'vitest';
import { describeSpectatorView } from './spectatorView';

describe('describeSpectatorView', () => {
  it('shows waiting before the first session-status arrives', () => {
    expect(describeSpectatorView(null, false).kind).toBe('waiting');
  });

  it.each([
    ['absent', 'absent'],
    ['waiting', 'absent'],
    ['waiting', 'waiting'],
    ['paired', 'waiting'],
  ] as const)('shows waiting while host=%s guest=%s', (host, guest) => {
    expect(describeSpectatorView({ host, guest }, true).kind).toBe('waiting');
  });

  it('shows waiting between shows even if a stale stream remains', () => {
    expect(describeSpectatorView({ host: 'paired', guest: 'waiting' }, true).kind).toBe('waiting');
  });

  it('shows connecting when on air but no stream has arrived yet', () => {
    expect(describeSpectatorView({ host: 'paired', guest: 'paired' }, false).kind).toBe(
      'connecting',
    );
  });

  it('shows live when on air with a stream', () => {
    expect(describeSpectatorView({ host: 'paired', guest: 'paired' }, true)).toEqual({
      kind: 'live',
    });
  });
});
