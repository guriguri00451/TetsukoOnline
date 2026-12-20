import type { RecordingAudioMix } from '../record/audioMix';
import type { RecordingCompositor, RecordSource } from '../record/compositor';
import type { ShowOverlayState } from '../ui/showOverlay';

/** 合成 canvas の録画フレームレート（TECH 7 章） */
export const RECORD_CAPTURE_FPS = 30;

export interface RecorderLike {
  start: () => void;
  stop: () => Promise<Blob>;
  discard: () => void;
}

export interface ShowRecordingDeps {
  mix: Pick<RecordingAudioMix, 'stream' | 'addStream'>;
  compositor: Pick<RecordingCompositor, 'captureStream' | 'draw'>;
  /** MediaRecorder 非対応などで作れないときは throw する（理由を通知に出す） */
  createRecorder: (videoTrack: MediaStreamTrack, audioTrack: MediaStreamTrack) => RecorderLike;
}

/** 観戦者へ送る映像・音声（録画とは独立。録画の同意がなくても作れる） */
export interface BroadcastTracks {
  videoTrack: MediaStreamTrack;
  audioTrack: MediaStreamTrack;
}

export type RecordingStartResult = { ok: true } | { ok: false; reason: string };

/**
 * 1 回の番組の録画。録画できない端末でも番組は止めないため、start は throw せず結果で返す。
 * stop 中も isActive は true のまま（待機キューへ戻る判断に使うので、終わりきるまで「録画あり」とする）
 */
export class ShowRecording {
  private recorder: RecorderLike | null = null;
  private telop: ShowOverlayState | null = null;
  private isBroadcasting = false;

  constructor(private readonly deps: ShowRecordingDeps) {}

  get isActive(): boolean {
    return this.recorder !== null;
  }

  start(audioStreams: readonly (MediaStream | null)[]): RecordingStartResult {
    if (this.recorder !== null) return { ok: true };
    try {
      for (const stream of audioStreams) this.addAudioStream(stream);
      const audioTrack = this.deps.mix.stream.getAudioTracks()[0];
      if (audioTrack === undefined) throw new Error('録画用の音声トラックがありません');
      const videoTrack = this.deps.compositor.captureStream(RECORD_CAPTURE_FPS).getVideoTracks()[0];
      if (videoTrack === undefined) throw new Error('録画用の映像トラックがありません');
      const recorder = this.deps.createRecorder(videoTrack, audioTrack);
      recorder.start();
      this.recorder = recorder;
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /** 相手の音声は接続のたびに別の MediaStream になる。同じものは mix 側で無視される */
  addAudioStream(stream: MediaStream | null): void {
    if (stream !== null) this.deps.mix.addStream(stream);
  }

  /**
   * 観戦者へ送るトラックを作る。録画していなくても合成 canvas を描く必要があるので、
   * 観戦者がいる間は setBroadcasting(true) にすること
   */
  createBroadcastTracks(fps: number): BroadcastTracks {
    const videoTrack = this.deps.compositor.captureStream(fps).getVideoTracks()[0];
    if (videoTrack === undefined) throw new Error('観戦用の映像トラックがありません');
    const audioTrack = this.deps.mix.stream.getAudioTracks()[0];
    if (audioTrack === undefined) throw new Error('観戦用の音声トラックがありません');
    return { videoTrack, audioTrack };
  }

  setBroadcasting(isBroadcasting: boolean): void {
    this.isBroadcasting = isBroadcasting;
  }

  get shouldDraw(): boolean {
    return this.recorder !== null || this.isBroadcasting;
  }

  setTelop(state: ShowOverlayState | null): void {
    this.telop = state;
  }

  /** studio.render() と同じフレーム内で呼ぶ（WebGL の描画バッファは次フレームで消える） */
  draw(source: RecordSource): void {
    if (!this.shouldDraw) return;
    this.deps.compositor.draw(source, this.telop);
  }

  getIndicator(): { isRecording: boolean; isOpening: boolean } {
    return { isRecording: this.recorder !== null, isOpening: this.telop?.kind === 'opening' };
  }

  /** 録画が無ければ null */
  async stop(): Promise<Blob | null> {
    const recorder = this.recorder;
    if (recorder === null) return null;
    try {
      return await recorder.stop();
    } finally {
      this.recorder = null;
    }
  }

  discard(): void {
    this.recorder?.discard();
    this.recorder = null;
    this.telop = null;
  }
}
