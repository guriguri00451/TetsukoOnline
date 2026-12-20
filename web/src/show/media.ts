import { z } from 'zod';

export const MEDIA_CONFIG_URL = '/media.json';

export const MEDIA_KEYS = [
  'opening',
  'ending',
  'countdown5sec',
  'countdown4',
  'countdown3',
  'countdown2',
  'countdown1',
] as const;
export type MediaKey = (typeof MEDIA_KEYS)[number];

// 外部 URL（http:, https:, //host/...）や相対パスを弾き、同一オリジンの絶対パスだけ許す。
// 設定ファイル経由で第三者の音源を読み込ませないため。
const sameOriginPathSchema = z
  .string()
  .regex(/^\/(?![/\\])[^\s\\]*$/, '"/" で始まる同一オリジンのパスだけ指定できます');

const mediaConfigSchema = z.object({
  opening: sameOriginPathSchema,
  ending: sameOriginPathSchema,
  countdown5sec: sameOriginPathSchema,
  countdown4: sameOriginPathSchema,
  countdown3: sameOriginPathSchema,
  countdown2: sameOriginPathSchema,
  countdown1: sameOriginPathSchema,
});

export type MediaConfig = z.infer<typeof mediaConfigSchema>;

export function parseMediaConfig(json: unknown): MediaConfig {
  return mediaConfigSchema.parse(json);
}

export type MediaFetchFn = (
  input: string,
) => Promise<Pick<Response, 'ok' | 'status' | 'arrayBuffer'>>;

export interface PlayOptions {
  /** 指定すると 0 から線形に音量を上げる。録画側にも同じ音が乗る */
  fadeInMs?: number;
}

export class MediaPlayer {
  private readonly buffers = new Map<MediaKey, AudioBuffer>();
  private currentSource: AudioBufferSourceNode | null = null;
  private currentGain: GainNode | null = null;

  constructor(
    private readonly audioContext: AudioContext,
    private readonly config: MediaConfig,
    private readonly destination: AudioNode = audioContext.destination,
  ) {}

  // 1 つ失敗しても残りは読み込む。番組は止めない（無音で続ける）。
  async load(fetchFn: MediaFetchFn): Promise<void> {
    await Promise.all(MEDIA_KEYS.map((key) => this.loadOne(key, fetchFn)));
  }

  play(key: MediaKey, options: PlayOptions = {}): void {
    const buffer = this.buffers.get(key);
    if (!buffer) return;
    this.stopAll();
    const source = this.audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(this.fadeNode(options.fadeInMs) ?? this.destination);
    source.onended = () => {
      if (this.currentSource === source) this.currentSource = null;
    };
    source.start();
    this.currentSource = source;
  }

  stopAll(): void {
    const source = this.currentSource;
    if (!source) return;
    this.currentSource = null;
    source.onended = null;
    try {
      source.stop();
    } catch (error) {
      // すでに終了済みのソースの stop() は InvalidStateError になりうるが、目的（止まっている）は達成済み
      console.warn('[media] stop に失敗しました（無視して続行）', error);
    }
    source.disconnect();
    this.currentGain?.disconnect();
    this.currentGain = null;
  }

  // フェードが必要なときだけ GainNode を挟む。destination へつなぐのも GainNode 側
  private fadeNode(fadeInMs: number | undefined): GainNode | null {
    if (!fadeInMs || fadeInMs <= 0) return null;
    const gain = this.audioContext.createGain();
    const now = this.audioContext.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + fadeInMs / 1000);
    gain.connect(this.destination);
    this.currentGain = gain;
    return gain;
  }

  private async loadOne(key: MediaKey, fetchFn: MediaFetchFn): Promise<void> {
    const url = this.config[key];
    try {
      const response = await fetchFn(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.arrayBuffer();
      this.buffers.set(key, await this.audioContext.decodeAudioData(data));
    } catch (error) {
      console.warn(`[media] ${key}（${url}）の読み込みに失敗しました。無音で続けます`, error);
    }
  }
}
