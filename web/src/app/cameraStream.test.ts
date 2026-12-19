import { describe, expect, it, vi } from 'vitest';
import { releaseCameraStream } from './cameraStream';

describe('releaseCameraStream', () => {
  it('stops every track and clears video.srcObject', () => {
    const stopVideo = vi.fn();
    const stopAudio = vi.fn();
    const stream = {
      getTracks: () => [{ stop: stopVideo }, { stop: stopAudio }],
    } as unknown as MediaStream;
    const video = { srcObject: stream } as unknown as HTMLVideoElement;

    releaseCameraStream(stream, video);

    expect(stopVideo).toHaveBeenCalledTimes(1);
    expect(stopAudio).toHaveBeenCalledTimes(1);
    expect(video.srcObject).toBeNull();
  });

  it('does not throw when stream is null', () => {
    const video = { srcObject: null } as unknown as HTMLVideoElement;

    expect(() => releaseCameraStream(null, video)).not.toThrow();
  });
});
