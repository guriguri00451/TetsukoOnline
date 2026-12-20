import { describe, expect, it, vi } from 'vitest';
import { enterFullscreenSoon } from './fullscreen';

function createTapTarget(): { target: EventTarget; tap: () => void } {
  const target = new EventTarget();
  return { target, tap: () => target.dispatchEvent(new Event('pointerup')) };
}

describe('enterFullscreenSoon', () => {
  it('enters fullscreen right away when the browser allows it', async () => {
    const request = vi.fn().mockResolvedValue(undefined);
    const { target } = createTapTarget();

    await enterFullscreenSoon({ request, isFullscreen: () => false, tapTarget: target });

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('retries on the next tap when the first request is rejected', async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Permissions check failed'))
      .mockResolvedValue(undefined);
    const { target, tap } = createTapTarget();
    await enterFullscreenSoon({ request, isFullscreen: () => false, tapTarget: target });

    tap();

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('retries only once even if the user taps many times', async () => {
    const request = vi.fn().mockRejectedValue(new TypeError('denied'));
    const { target, tap } = createTapTarget();
    await enterFullscreenSoon({ request, isFullscreen: () => false, tapTarget: target });

    tap();
    tap();
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('does nothing when already fullscreen', async () => {
    const request = vi.fn().mockResolvedValue(undefined);
    const { target } = createTapTarget();

    await enterFullscreenSoon({ request, isFullscreen: () => true, tapTarget: target });

    expect(request).not.toHaveBeenCalled();
  });
});
