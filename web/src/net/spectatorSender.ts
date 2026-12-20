import type { IceServer, ServerMessage, SignalPayload } from '@tetsuko/shared';
import { STUN_SERVER_URL, VIDEO_CONTENT_HINT } from './peer';

/** 観戦者へ送る映像の fps。司会スマホの描画がカクつくなら下げる（実機で測る） */
export const SPECTATOR_CAPTURE_FPS = 30;
/** 観戦者向けの映像ビットレート上限。ゲスト宛（VIDEO_MAX_BITRATE_BPS）とは別に調整できるよう分けてある */
export const SPECTATOR_VIDEO_MAX_BITRATE_BPS = 2_500_000;
// peer.ts と同じ理由：payload に sdpMid が無いので BUNDLE 前提で 0 を指す
const CANDIDATE_MLINE_INDEX = 0;

// 'disconnected' は一時的に戻ることがあるので、作り直しの対象にしない
const DEAD_STATES: readonly RTCPeerConnectionState[] = ['failed', 'closed'];

export interface SpectatorSenderOptions {
  /** 合成 canvas の captureStream の映像（テロップ込みの番組画面） */
  videoTrack: MediaStreamTrack;
  /** 司会のマイク + ゲストの声 + BGM を混ぜたトラック */
  audioTrack: MediaStreamTrack;
  sendSignal: (payload: SignalPayload) => void;
  /** 観戦者がつながっている間 true。合成 canvas を描くかの判断に使う */
  onActiveChange?: (isActive: boolean) => void;
  /** 観戦者側の不調は番組を止める理由にならないので、致命的エラーにはせず警告として渡す */
  onWarn?: (reason: string) => void;
  /** テストで差し替える */
  createConnection?: (config: RTCConfiguration) => RTCPeerConnection;
}

export interface SpectatorSender {
  /** 観戦者向けのメッセージなら処理して true。そうでなければ false（呼び出し側が続きを処理する） */
  handleServerMessage: (message: ServerMessage) => boolean;
  isActive: () => boolean;
  close: () => void;
}

/**
 * 司会から観戦者への 2 本目の RTCPeerConnection（司会が offer、観戦者は受信専用）。
 * ゲストとの接続（peer.ts）とは完全に独立していて、観戦者の出入りや失敗は番組に影響しない。
 */
export function createSpectatorSender(options: SpectatorSenderOptions): SpectatorSender {
  const createConnection =
    options.createConnection ?? ((config: RTCConfiguration) => new RTCPeerConnection(config));
  let connection: RTCPeerConnection | null = null;
  let isActive = false;
  let isRemoteDescriptionSet = false;
  let pendingCandidates: string[] = [];
  // description の適用は非同期なので、後続の candidate が追い越さないよう直列化する。
  // 世代が変わった（作り直し・close）あとの古い処理は捨てる
  let queue: Promise<void> = Promise.resolve();
  let generation = 0;

  const warn = (reason: string, error?: unknown): void => {
    const detail = error instanceof Error ? `: ${error.message}` : '';
    options.onWarn?.(`spectator: ${reason}${detail}`);
  };

  const setActive = (next: boolean): void => {
    if (isActive === next) return;
    isActive = next;
    options.onActiveChange?.(next);
  };

  const enqueue = (task: () => Promise<void>, label: string): void => {
    const taskGeneration = generation;
    queue = queue
      .then(() => (taskGeneration === generation ? task() : undefined))
      .catch((error: unknown) => {
        if (taskGeneration === generation) warn(`${label} failed`, error);
      });
  };

  const limitVideoBitrate = async (target: RTCPeerConnection): Promise<void> => {
    const sender = target.getSenders().find((candidate) => candidate.track === options.videoTrack);
    const parameters = sender?.getParameters();
    const [encoding] = parameters?.encodings ?? [];
    if (!sender || !parameters || !encoding) return;
    encoding.maxBitrate = SPECTATOR_VIDEO_MAX_BITRATE_BPS;
    await sender.setParameters(parameters);
  };

  const reset = (): void => {
    generation += 1;
    connection?.close();
    connection = null;
    isRemoteDescriptionSet = false;
    pendingCandidates = [];
  };

  const start = async (iceServers: IceServer[]): Promise<void> => {
    const created = createConnection({
      iceServers: iceServers.length > 0 ? iceServers : [{ urls: STUN_SERVER_URL }],
    });
    connection = created;
    options.videoTrack.contentHint = VIDEO_CONTENT_HINT;
    created.addTrack(options.videoTrack);
    created.addTrack(options.audioTrack);
    created.addEventListener('icecandidate', (event) => {
      if (connection === created && event.candidate) {
        options.sendSignal({ candidate: event.candidate.candidate });
      }
    });
    created.addEventListener('connectionstatechange', () => {
      if (connection === created && DEAD_STATES.includes(created.connectionState)) {
        warn(`connection ${created.connectionState}`);
      }
    });
    await created.setLocalDescription(await created.createOffer());
    try {
      await limitVideoBitrate(created);
    } catch (error) {
      // 帯域制限は品質調整にすぎない。失敗しても接続は成立させる
      warn('limitVideoBitrate failed, continuing without bitrate limit', error);
    }
    const sdp = created.localDescription?.sdp;
    if (sdp) options.sendSignal({ sdp });
  };

  const applyAnswer = async (sdp: string): Promise<void> => {
    if (connection === null || isRemoteDescriptionSet) return;
    await connection.setRemoteDescription({ type: 'answer', sdp });
    isRemoteDescriptionSet = true;
    const flushed = pendingCandidates;
    pendingCandidates = [];
    for (const candidate of flushed) await addCandidate(candidate);
  };

  const addCandidate = async (candidate: string): Promise<void> => {
    await connection?.addIceCandidate({ candidate, sdpMLineIndex: CANDIDATE_MLINE_INDEX });
  };

  const handleSignal = (payload: SignalPayload): void => {
    if ('sdp' in payload) {
      enqueue(() => applyAnswer(payload.sdp), 'apply answer');
    } else if (!isRemoteDescriptionSet) {
      pendingCandidates.push(payload.candidate);
    } else {
      enqueue(() => addCandidate(payload.candidate), 'add candidate');
    }
  };

  return {
    handleServerMessage: (message) => {
      switch (message.type) {
        case 'spectator-joined': {
          // 司会が待機に戻り直すたびにサーバが送り直してくる。生きている接続は作り直さない
          // （作り直すと番組の合間ごとに観戦画面が一瞬途切れる）
          const isAlive = connection !== null && !DEAD_STATES.includes(connection.connectionState);
          if (isAlive) return true;
          reset();
          setActive(true);
          enqueue(() => start(message.iceServers), 'start');
          return true;
        }
        case 'spectator-left':
          reset();
          setActive(false);
          return true;
        case 'signal':
          if (message.from !== 'spectator') return false;
          handleSignal(message.payload);
          return true;
        default:
          return false;
      }
    },
    isActive: () => isActive,
    close: () => {
      reset();
      setActive(false);
    },
  };
}
