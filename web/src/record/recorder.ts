export const VIDEO_BITS_PER_SECOND = 2_500_000;
const TIMESLICE_MS = 1000;

const MIME_TYPE_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
] as const;

export function pickMimeType(isTypeSupported: (mimeType: string) => boolean): string | null {
  return MIME_TYPE_CANDIDATES.find((mimeType) => isTypeSupported(mimeType)) ?? null;
}

export type MediaRecorderConstructor = new (
  stream: MediaStream,
  options?: MediaRecorderOptions,
) => MediaRecorder;

export interface ShowRecorderOptions {
  mimeType: string;
  /** テストでフェイクに差し替える */
  recorderConstructor?: MediaRecorderConstructor;
  createStream?: (tracks: MediaStreamTrack[]) => MediaStream;
}

export class ShowRecorder {
  private readonly recorder: MediaRecorder;
  private readonly mimeType: string;
  private chunks: Blob[] = [];

  constructor(
    videoTrack: MediaStreamTrack,
    audioTrack: MediaStreamTrack,
    options: ShowRecorderOptions,
  ) {
    const RecorderConstructor = options.recorderConstructor ?? MediaRecorder;
    const createStream = options.createStream ?? ((tracks) => new MediaStream(tracks));
    this.mimeType = options.mimeType;
    this.recorder = new RecorderConstructor(createStream([videoTrack, audioTrack]), {
      mimeType: options.mimeType,
      videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
    });
    this.recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };
  }

  start(): void {
    this.recorder.start(TIMESLICE_MS);
  }

  stop(): Promise<Blob> {
    // 途切れ処理などで既に止まっていても reject せず、貯めた分で保存できるようにする
    if (this.recorder.state === 'inactive') return Promise.resolve(this.toBlob());
    return new Promise((resolve) => {
      this.recorder.onstop = () => resolve(this.toBlob());
      this.recorder.stop();
    });
  }

  discard(): void {
    this.chunks = [];
    this.recorder.ondataavailable = null;
    this.recorder.onstop = null;
    if (this.recorder.state !== 'inactive') this.recorder.stop();
  }

  private toBlob(): Blob {
    return new Blob(this.chunks, { type: this.mimeType });
  }
}
