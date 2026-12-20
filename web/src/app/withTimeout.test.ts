import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from './withTimeout';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('withTimeout', () => {
  it('resolves with the value when the promise settles in time', async () => {
    const result = withTimeout(Promise.resolve('ok'), 1000, '遅い');

    await expect(result).resolves.toBe('ok');
  });

  it('rejects with the given message when the promise takes too long', async () => {
    const result = withTimeout(new Promise<never>(() => undefined), 1000, '読み込みが終わりません');
    const assertion = expect(result).rejects.toThrow('読み込みが終わりません');

    await vi.advanceTimersByTimeAsync(1000);

    await assertion;
  });
});
