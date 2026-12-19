import { beforeEach, describe, expect, it, vi } from 'vitest';

const detectForVideo = vi.fn();
const close = vi.fn();

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn(async () => ({})) },
  FaceLandmarker: { createFromOptions: vi.fn(async () => ({ detectForVideo, close })) },
}));

import { FaceTracker } from './tracker';

function createVideo() {
  const callbacks: ((now: number) => void)[] = [];
  const video = {
    requestVideoFrameCallback: vi.fn((callback: (now: number) => void) => {
      callbacks.push(callback);
      return callbacks.length;
    }),
    cancelVideoFrameCallback: vi.fn(),
  };
  return { video: video as unknown as HTMLVideoElement, raw: video, callbacks };
}

describe('FaceTracker', () => {
  beforeEach(() => {
    detectForVideo.mockReset();
    close.mockReset();
  });

  it('detectForVideo が throw すると stop され、onError が 1 回呼ばれ、次フレームを要求しない', async () => {
    const failure = new Error('inference failed');
    detectForVideo.mockImplementation(() => {
      throw failure;
    });
    const { video, raw, callbacks } = createVideo();
    const onError = vi.fn();
    const tracker = new FaceTracker(video, vi.fn(), onError);
    await tracker.start();
    expect(raw.requestVideoFrameCallback).toHaveBeenCalledTimes(1);

    callbacks[0]?.(100);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(close).toHaveBeenCalledTimes(1);
    expect(raw.requestVideoFrameCallback).toHaveBeenCalledTimes(1);
  });

  it('正常時は次フレームを要求する', async () => {
    detectForVideo.mockReturnValue({
      faceLandmarks: [],
      facialTransformationMatrixes: [],
      faceBlendshapes: [],
    });
    const { video, raw, callbacks } = createVideo();
    const onError = vi.fn();
    const tracker = new FaceTracker(video, vi.fn(), onError);
    await tracker.start();

    callbacks[0]?.(100);

    expect(onError).not.toHaveBeenCalled();
    expect(raw.requestVideoFrameCallback).toHaveBeenCalledTimes(2);
  });
});
