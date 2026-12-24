export const VIDEO_BITS_PER_SECOND = 2_500_000;
const TIMESLICE_MS = 1000;
// onstop が来ない異常時でも呼び出し側（終了処理）が固まらないための上限
const STOP_TIMEOUT_MS = 5_000;

// Safari（iOS 含む）と Chrome の両方で録れて、そのまま再生・共有しやすい MP4 だけにする。
// AAC を録れない Chrome の版は Opus 入り MP4 になる（YouTube はどちらも受け付ける）
const MIME_TYPE_CANDIDATES = [
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1,opus',
  'video/mp4',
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
      let isSettled = false;
      const finish = (): void => {
        if (isSettled) return;
        isSettled = true;
        clearTimeout(timeoutId);
        this.recorder.onstop = null;
        this.recorder.onerror = null;
        resolve(this.toBlob());
      };
      const timeoutId = setTimeout(() => {
        console.warn(
          `ShowRecorder: onstop が ${STOP_TIMEOUT_MS}ms 以内に来なかったため蓄積分で終了します`,
        );
        finish();
      }, STOP_TIMEOUT_MS);
      this.recorder.onstop = finish;
      this.recorder.onerror = (event) => {
        console.warn('ShowRecorder: MediaRecorder がエラーを通知したため蓄積分で終了します', event);
        finish();
      };
      try {
        this.recorder.stop();
      } catch (error) {
        console.warn('ShowRecorder: recorder.stop() が失敗したため蓄積分で終了します', error);
        finish();
      }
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
