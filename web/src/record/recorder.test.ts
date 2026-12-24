import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  pickMimeType,
  ShowRecorder,
  VIDEO_BITS_PER_SECOND,
  type MediaRecorderConstructor,
} from './recorder';

describe('pickMimeType', () => {
  it('prefers H.264 + AAC when everything is supported', () => {
    expect(pickMimeType(() => true)).toBe('video/mp4;codecs=avc1,mp4a.40.2');
  });

  it('falls back to H.264 + Opus when AAC is unsupported', () => {
    expect(pickMimeType((type) => !type.includes('mp4a'))).toBe('video/mp4;codecs=avc1,opus');
  });

  it('falls back to plain mp4', () => {
    expect(pickMimeType((type) => type === 'video/mp4')).toBe('video/mp4');
  });

  it('never picks webm even when only webm is supported', () => {
    expect(pickMimeType((type) => type.startsWith('video/webm'))).toBeNull();
  });

  it('returns null when nothing is supported', () => {
    expect(pickMimeType(() => false)).toBeNull();
  });
});

class FakeMediaRecorder {
  static last: FakeMediaRecorder;
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  stopBehavior: 'normal' | 'throw' | 'silent' = 'normal';
  timeslice: number | undefined;
  constructor(
    readonly stream: unknown,
    readonly options: MediaRecorderOptions | undefined,
  ) {
    FakeMediaRecorder.last = this;
  }
  start(timeslice?: number): void {
    this.state = 'recording';
    this.timeslice = timeslice;
  }
  stop(): void {
    if (this.stopBehavior === 'throw') throw new Error('stop failed');
    if (this.stopBehavior === 'silent') return;
    this.state = 'inactive';
    this.onstop?.();
  }
  emit(text: string): void {
    this.ondataavailable?.({ data: new Blob([text]) });
  }
}

function createRecorder(): ShowRecorder {
  return new ShowRecorder({} as MediaStreamTrack, {} as MediaStreamTrack, {
    mimeType: 'video/mp4',
    recorderConstructor: FakeMediaRecorder as unknown as MediaRecorderConstructor,
    createStream: () => ({}) as MediaStream,
  });
}

describe('ShowRecorder', () => {
  it('starts with a 1 second timeslice', () => {
    createRecorder().start();
    expect(FakeMediaRecorder.last.timeslice).toBe(1000);
  });

  it('passes the video bitrate constant', () => {
    createRecorder();
    expect(FakeMediaRecorder.last.options?.videoBitsPerSecond).toBe(VIDEO_BITS_PER_SECOND);
  });

  it('resolves stop() with the collected chunks', async () => {
    const recorder = createRecorder();
    recorder.start();
    FakeMediaRecorder.last.emit('ab');
    FakeMediaRecorder.last.emit('cd');
    const blob = await recorder.stop();
    expect(blob.size).toBe(4);
  });

  it('resolves stop() with collected chunks even if already stopped', async () => {
    const recorder = createRecorder();
    recorder.start();
    FakeMediaRecorder.last.emit('ab');
    FakeMediaRecorder.last.state = 'inactive';
    expect((await recorder.stop()).size).toBe(2);
  });

  it('drops chunks and stops the recorder on discard', async () => {
    const recorder = createRecorder();
    recorder.start();
    FakeMediaRecorder.last.emit('ab');
    recorder.discard();
    expect([FakeMediaRecorder.last.state, (await recorder.stop()).size]).toEqual(['inactive', 0]);
  });

  describe('stop() が onstop に依存できない場合', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('resolves with collected chunks when onerror fires', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const recorder = createRecorder();
      recorder.start();
      FakeMediaRecorder.last.emit('ab');
      FakeMediaRecorder.last.stopBehavior = 'silent';
      const pending = recorder.stop();
      FakeMediaRecorder.last.onerror?.(new Event('error'));
      expect((await pending).size).toBe(2);
    });

    it('resolves with collected chunks when recorder.stop() throws', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const recorder = createRecorder();
      recorder.start();
      FakeMediaRecorder.last.emit('ab');
      FakeMediaRecorder.last.stopBehavior = 'throw';
      expect((await recorder.stop()).size).toBe(2);
      expect(warn).toHaveBeenCalled();
    });

    it('resolves after 5 seconds when onstop never fires', async () => {
      vi.useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const recorder = createRecorder();
      recorder.start();
      FakeMediaRecorder.last.emit('ab');
      FakeMediaRecorder.last.stopBehavior = 'silent';
      const pending = recorder.stop();
      await vi.advanceTimersByTimeAsync(5_000);
      expect((await pending).size).toBe(2);
    });
  });
});
