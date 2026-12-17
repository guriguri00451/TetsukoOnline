import { describe, expect, it } from 'vitest';
import {
  pickMimeType,
  ShowRecorder,
  VIDEO_BITS_PER_SECOND,
  type MediaRecorderConstructor,
} from './recorder';

describe('pickMimeType', () => {
  it('prefers vp9 when everything is supported', () => {
    expect(pickMimeType(() => true)).toBe('video/webm;codecs=vp9,opus');
  });

  it('falls back to vp8 when vp9 is unsupported', () => {
    expect(pickMimeType((type) => !type.includes('vp9'))).toBe('video/webm;codecs=vp8,opus');
  });

  it('falls back to plain webm', () => {
    expect(pickMimeType((type) => type === 'video/webm')).toBe('video/webm');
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
    this.state = 'inactive';
    this.onstop?.();
  }
  emit(text: string): void {
    this.ondataavailable?.({ data: new Blob([text]) });
  }
}

function createRecorder(): ShowRecorder {
  return new ShowRecorder({} as MediaStreamTrack, {} as MediaStreamTrack, {
    mimeType: 'video/webm',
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
});
