import { AudioLevelReader } from '../show/audioLevel';
import {
  MEDIA_CONFIG_URL,
  MediaPlayer,
  parseMediaConfig,
  type MediaConfig,
  type MediaFetchFn,
} from '../show/media';
import { loadTopics, type Topic } from '../show/topics';

export interface ShowAssets {
  media: MediaPlayer;
  topics: Topic[];
}

type JsonFetchFn = (input: string) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

async function loadMediaConfig(fetchFn: JsonFetchFn): Promise<MediaConfig> {
  let response;
  try {
    response = await fetchFn(MEDIA_CONFIG_URL);
  } catch (error) {
    throw new Error(`BGM 設定の取得に失敗しました（通信エラー）: ${String(error)}`, {
      cause: error,
    });
  }
  if (!response.ok) throw new Error(`BGM 設定の取得に失敗しました（HTTP ${response.status}）`);
  try {
    return parseMediaConfig(await response.json());
  } catch (error) {
    throw new Error(`BGM 設定（media.json）の内容が不正です: ${String(error)}`, { cause: error });
  }
}

/**
 * 設定・お題の失敗は呼び出し側のエラー表示へ伝える（理由付きの Error）。
 * 個々の音源の読み込み失敗は MediaPlayer が握って無音で続ける
 */
export async function loadShowAssets(
  audioContext: AudioContext,
  fetchFn: JsonFetchFn & MediaFetchFn = (input) => fetch(input),
  /** BGM の出力先。録画するとき BGM バスを渡す。省略時はスピーカー */
  mediaDestination: AudioNode = audioContext.destination,
): Promise<ShowAssets> {
  const [config, topics] = await Promise.all([loadMediaConfig(fetchFn), loadTopics(fetchFn)]);
  const media = new MediaPlayer(audioContext, config, mediaDestination);
  await media.load(fetchFn);
  return { media, topics };
}

export interface LevelReader {
  read: () => number;
  dispose: () => void;
}

export type CreateLevelReader = (stream: MediaStream) => LevelReader;

/**
 * 司会用。自分のマイクと相手の音声の音量を読む（自動カメラ用）。
 * 相手の音声は接続のたびに別の MediaStream になるので、差し替わったら読み取りを作り直す
 */
export class LevelMonitor {
  private readonly ownReader: LevelReader;
  private remoteReader: LevelReader | null = null;
  private remoteStream: MediaStream | null = null;

  constructor(
    ownStream: MediaStream,
    private readonly createReader: CreateLevelReader,
  ) {
    this.ownReader = createReader(ownStream);
  }

  /** 相手が未接続・音声が無いときの相手の音量は 0 */
  read(remote: MediaStream | null): { ownLevel: number; remoteLevel: number } {
    if (remote !== this.remoteStream) {
      this.remoteReader?.dispose();
      this.remoteReader = remote ? this.createReader(remote) : null;
      this.remoteStream = remote;
    }
    return { ownLevel: this.ownReader.read(), remoteLevel: this.remoteReader?.read() ?? 0 };
  }

  dispose(): void {
    this.ownReader.dispose();
    this.remoteReader?.dispose();
    this.remoteReader = null;
    this.remoteStream = null;
  }
}

export function createAudioLevelReaderFactory(audioContext: AudioContext): CreateLevelReader {
  return (stream) => new AudioLevelReader(stream, audioContext);
}
