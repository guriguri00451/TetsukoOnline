import type { IceServer, ServerMessage, SignalPayload } from '@tetsuko/shared';
import { STUN_SERVER_URL } from '../net/peer';

// peer.ts と同じ理由：payload に sdpMid が無いので BUNDLE 前提で 0 を指す
const CANDIDATE_MLINE_INDEX = 0;

export interface SpectatorReceiverOptions {
  sendSignal: (payload: SignalPayload) => void;
  /** 映像（と音声）が届いたら呼ばれる。接続が切れたら null */
  onStream: (stream: MediaStream | null) => void;
  onWarn: (reason: string) => void;
  /** テストで差し替える */
  createConnection?: (config: RTCConfiguration) => RTCPeerConnection;
}

export interface SpectatorReceiver {
  handleServerMessage: (message: ServerMessage) => void;
  close: () => void;
}

/**
 * 観戦者側の受信専用 RTCPeerConnection。司会が offer を出すので answer を返すだけ。
 * 司会が（番組をまたいで／つなぎ直して）新しい offer を出したら、古い接続を捨てて受け直す。
 */
export function createSpectatorReceiver(options: SpectatorReceiverOptions): SpectatorReceiver {
  const createConnection =
    options.createConnection ?? ((config: RTCConfiguration) => new RTCPeerConnection(config));
  let iceServers: IceServer[] = [{ urls: STUN_SERVER_URL }];
  let connection: RTCPeerConnection | null = null;
  let stream: MediaStream | null = null;
  let isRemoteDescriptionSet = false;
  let pendingCandidates: string[] = [];
  // 直列化と世代の考え方は spectatorSender.ts と同じ
  let queue: Promise<void> = Promise.resolve();
  let generation = 0;

  const warn = (reason: string, error?: unknown): void => {
    const detail = error instanceof Error ? `: ${error.message}` : '';
    options.onWarn(`${reason}${detail}`);
  };

  const enqueue = (task: () => Promise<void>, label: string): void => {
    const taskGeneration = generation;
    queue = queue
      .then(() => (taskGeneration === generation ? task() : undefined))
      .catch((error: unknown) => {
        if (taskGeneration === generation) warn(`${label} failed`, error);
      });
  };

  const reset = (): void => {
    generation += 1;
    connection?.close();
    connection = null;
    stream = null;
    isRemoteDescriptionSet = false;
    pendingCandidates = [];
  };

  const addCandidate = async (candidate: string): Promise<void> => {
    await connection?.addIceCandidate({ candidate, sdpMLineIndex: CANDIDATE_MLINE_INDEX });
  };

  const applyOffer = async (sdp: string): Promise<void> => {
    reset();
    options.onStream(null);
    const created = createConnection({ iceServers });
    connection = created;
    created.addEventListener('icecandidate', (event) => {
      if (connection === created && event.candidate) {
        options.sendSignal({ candidate: event.candidate.candidate });
      }
    });
    created.addEventListener('track', (event) => {
      if (connection !== created) return;
      // 映像と音声は別々の track イベントで届く。1 本の MediaStream にまとめて <video> に渡す
      stream ??= new MediaStream();
      stream.addTrack(event.track);
      options.onStream(stream);
    });
    created.addEventListener('connectionstatechange', () => {
      if (connection !== created) return;
      if (created.connectionState === 'failed' || created.connectionState === 'closed') {
        options.onStream(null);
      }
    });
    await created.setRemoteDescription({ type: 'offer', sdp });
    isRemoteDescriptionSet = true;
    await created.setLocalDescription(await created.createAnswer());
    const answer = created.localDescription?.sdp;
    if (answer) options.sendSignal({ sdp: answer });
    const flushed = pendingCandidates;
    pendingCandidates = [];
    for (const candidate of flushed) await addCandidate(candidate);
  };

  return {
    handleServerMessage: (message) => {
      switch (message.type) {
        case 'watching':
          // 司会とつながるたびに届く。offer の前に ICE サーバを持たせるため
          iceServers = message.iceServers.length > 0 ? message.iceServers : iceServers;
          return;
        case 'signal':
          if ('sdp' in message.payload) {
            // 新しい offer が来たら candidate の溜まりも古い接続のものなので捨てる
            const { sdp } = message.payload;
            pendingCandidates = [];
            enqueue(() => applyOffer(sdp), 'apply offer');
          } else if (!isRemoteDescriptionSet) {
            pendingCandidates.push(message.payload.candidate);
          } else {
            const { candidate } = message.payload;
            enqueue(() => addCandidate(candidate), 'add candidate');
          }
          return;
        default:
          return;
      }
    },
    close: () => {
      reset();
      options.onStream(null);
    },
  };
}
