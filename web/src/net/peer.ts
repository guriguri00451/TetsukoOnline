import {
  parsePeerMessage,
  type IceServer,
  type PeerMessage,
  type ServerMessage,
  type SignalPayload,
} from '@tetsuko/shared';
import {
  INITIAL_SIGNALING_STATE,
  transitionSignaling,
  type SignalingAction,
  type SignalingState,
} from './signalingState';

export const STUN_SERVER_URL = 'stun:stun.cloudflare.com:3478';
export const VIDEO_MAX_BITRATE_BPS = 1_000_000;
export const VIDEO_CAPTURE_FPS = 30;
export const VIDEO_CONTENT_HINT = 'detail';
export const DATA_CHANNEL_LABEL = 'peer';
// echoCancellation / noiseSuppression は getUserMedia 側で効くので、呼び出し側がこれを渡す。
export const MIC_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
};
// payload に sdpMid が無いので行番号で指す。BUNDLE 前提で全 m-line が同じトランスポートを使うため 0 で足りる。
const CANDIDATE_MLINE_INDEX = 0;

export interface PeerOptions {
  /** `canvas.captureStream(VIDEO_CAPTURE_FPS)` 由来の映像トラック。 */
  videoTrack: MediaStreamTrack;
  audioTrack: MediaStreamTrack;
  sendSignal: (payload: SignalPayload) => void;
  onRemoteTrack: (track: MediaStreamTrack, streams: readonly MediaStream[]) => void;
  onPeerMessage: (message: PeerMessage) => void;
  /** DataChannel が開いたとき（接続ごとに 1 回）。番組の開始に使う。 */
  onChannelOpen?: () => void;
  onConnectionFailed: () => void;
  /** デバッグ表示用。failed の検知は onConnectionFailed を使う。 */
  onConnectionStateChange?: (state: RTCPeerConnectionState) => void;
  onError: (reason: string) => void;
  /** true なら P2P を試さず TURN 経由に固定する。TURN の動作確認用（通常は false）。 */
  forceRelay?: boolean;
}

export interface Peer {
  handleServerMessage: (message: ServerMessage) => void;
  sendPeerMessage: (message: PeerMessage) => boolean;
  /** 接続が無いときは null。デバッグ表示（TECH 10 章）用。 */
  getStats: () => Promise<RTCStatsReport | null>;
  close: () => void;
}

export function createPeer(options: PeerOptions): Peer {
  let signalingState: SignalingState = INITIAL_SIGNALING_STATE;
  // matched ごとに差し替わる。次の接続生成から使われる。
  let iceServers: IceServer[] = [{ urls: STUN_SERVER_URL }];
  let connection: RTCPeerConnection | null = null;
  let channel: RTCDataChannel | null = null;
  // description 適用は非同期なので、後続の candidate が追い越さないよう直列化する。
  let queue: Promise<void> = Promise.resolve();
  // close() 後も queue に積み済みのタスクが走り、新規接続を作ってしまう。永久フラグだと
  // 同じ peer で次のマッチをする（call.ts）ときに通話が成立しないので、世代で古いタスクだけ捨てる。
  let generation = 0;

  const reportError = (reason: string, error?: unknown): void => {
    const detail = error instanceof Error ? `: ${error.message}` : '';
    options.onError(`${reason}${detail}`);
  };

  const bindChannel = (next: RTCDataChannel): void => {
    channel = next;
    // datachannel イベントの時点で既に open のことがあるので、両方を見て 1 回だけ通知する
    let isOpenNotified = false;
    const notifyOpen = (): void => {
      if (isOpenNotified || channel !== next) return;
      isOpenNotified = true;
      options.onChannelOpen?.();
    };
    if (next.readyState === 'open') notifyOpen();
    else next.addEventListener('open', notifyOpen);
    next.addEventListener('message', (event: MessageEvent<unknown>) => {
      const result = parsePeerMessage(event.data);
      if (result.ok) options.onPeerMessage(result.message);
      else reportError(`invalid peer message: ${result.reason}`);
    });
  };

  const limitVideoBitrate = async (target: RTCPeerConnection): Promise<void> => {
    const sender = target.getSenders().find((s) => s.track === options.videoTrack);
    if (!sender) return;
    const parameters = sender.getParameters();
    // description 適用前は encodings が空なので、設定後に呼ぶこと。
    const [encoding] = parameters.encodings;
    if (!encoding) return;
    encoding.maxBitrate = VIDEO_MAX_BITRATE_BPS;
    await sender.setParameters(parameters);
  };

  const ensureConnection = (): RTCPeerConnection => {
    if (connection) return connection;
    const created = new RTCPeerConnection({
      iceServers,
      iceTransportPolicy: options.forceRelay === true ? 'relay' : 'all',
    });
    options.videoTrack.contentHint = VIDEO_CONTENT_HINT;
    created.addTrack(options.videoTrack);
    created.addTrack(options.audioTrack);
    created.addEventListener('icecandidate', (event) => {
      if (event.candidate) options.sendSignal({ candidate: event.candidate.candidate });
    });
    created.addEventListener('track', (event) => options.onRemoteTrack(event.track, event.streams));
    created.addEventListener('datachannel', (event) => bindChannel(event.channel));
    created.addEventListener('connectionstatechange', () => {
      options.onConnectionStateChange?.(created.connectionState);
      if (created.connectionState === 'failed') options.onConnectionFailed();
    });
    connection = created;
    return created;
  };

  const resetConnection = (): void => {
    channel?.close();
    connection?.close();
    channel = null;
    connection = null;
  };

  // 帯域制限は品質調整にすぎない。失敗しても SDP を送らないと通話自体が成立しないので続行する。
  const limitVideoBitrateSafely = async (target: RTCPeerConnection): Promise<void> => {
    try {
      await limitVideoBitrate(target);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.warn(`limitVideoBitrate failed, continuing without bitrate limit: ${detail}`);
    }
  };

  const sendLocalDescription = (target: RTCPeerConnection): void => {
    const sdp = target.localDescription?.sdp;
    if (sdp) options.sendSignal({ sdp });
  };

  const execute = async (action: SignalingAction): Promise<void> => {
    switch (action.type) {
      case 'reset-peer':
        resetConnection();
        return;
      case 'set-ice-servers':
        iceServers = action.iceServers;
        return;
      case 'create-offer': {
        const target = ensureConnection();
        // reliable・ordered は既定値。明示しておくと意図が読める。
        bindChannel(target.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true }));
        await target.setLocalDescription(await target.createOffer());
        await limitVideoBitrateSafely(target);
        sendLocalDescription(target);
        return;
      }
      case 'apply-offer': {
        const target = ensureConnection();
        await target.setRemoteDescription({ type: 'offer', sdp: action.sdp });
        await target.setLocalDescription(await target.createAnswer());
        await limitVideoBitrateSafely(target);
        sendLocalDescription(target);
        return;
      }
      case 'apply-answer':
        await ensureConnection().setRemoteDescription({ type: 'answer', sdp: action.sdp });
        return;
      case 'add-candidate':
        await ensureConnection().addIceCandidate({
          candidate: action.candidate,
          sdpMLineIndex: CANDIDATE_MLINE_INDEX,
        });
        return;
      case 'fail':
        reportError(action.reason);
        return;
    }
  };

  return {
    handleServerMessage: (message) => {
      const transition = transitionSignaling(signalingState, message);
      signalingState = transition.state;
      for (const action of transition.actions) {
        const taskGeneration = generation;
        queue = queue
          .then(() => {
            if (taskGeneration !== generation) return;
            return execute(action);
          })
          .catch((error: unknown) => {
            if (taskGeneration === generation) reportError(`${action.type} failed`, error);
          });
      }
    },
    sendPeerMessage: (message) => {
      if (channel?.readyState !== 'open') return false;
      try {
        channel.send(JSON.stringify(message));
        return true;
      } catch (error) {
        // readyState 確認後〜send の間に切断されると InvalidStateError になる。呼び出し側は false で再試行判断できる。
        const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        console.warn(`peer message send failed: ${detail}`);
        return false;
      }
    },
    getStats: async () => (connection ? connection.getStats() : null),
    close: () => {
      generation += 1;
      resetConnection();
    },
  };
}
