import type { PeerMessage, ServerMessage } from '@tetsuko/shared';
import { connectSignaling, type Signaling } from '../net/signaling';
import { createPeer, VIDEO_CAPTURE_FPS, type Peer } from '../net/peer';
import type { Role } from '../net/signalingState';
import { extractCallStats, type CallDebugInfo, type StatsEntry } from '../ui/debugOverlay';
import {
  AUDIO_PLAY_PROMPT,
  describeServerError,
  describeSignalingClose,
  nextRole,
  PEER_LEFT_NOTICE,
  shouldClearNotice,
  PoseSender,
} from './callLogic';
import type { ExpressionWeights } from '../face/expression';
import type { HeadTarget } from './headTarget';
import { createLostPoseSample, decodePose, PoseDelayBuffer, type PoseSample } from './remotePose';

const STATS_INTERVAL_MS = 1000;
const SIGNALING_PATH = '/ws';

export interface CallOptions {
  room: string;
  /** 送信する顔の展開 canvas（captureStream で映像トラックにする） */
  faceCanvas: HTMLCanvasElement;
  microphoneTrack: MediaStreamTrack;
  poseDelayMs: number;
  /** 相手の映像用（muted）。VideoTexture の元になる */
  remoteVideo: HTMLVideoElement;
  /** 相手の音声用（ミュートしない） */
  remoteAudio: HTMLAudioElement;
  onRoleChange: (role: Role | null) => void;
  /** 相手の映像が有効かどうか。false のとき相手のアバターから顔を外す */
  onRemoteVideoActive: (isActive: boolean) => void;
  /** 状態の通知（相手の退出など）。null で消す */
  onNotice: (text: string | null) => void;
  /** 再入室を待たない種類のエラー（満室・切断など） */
  onError: (context: string, detail: string) => void;
  /** 自動再生がブロックされ、クリックが要る間 true */
  onAudioBlocked: (isBlocked: boolean) => void;
}

export interface Call {
  sendLocalFace: (
    face: { target: HeadTarget; expression: ExpressionWeights } | null,
    nowMs: number,
  ) => void;
  /** 遅延バッファから取り出した最新の相手の姿勢。新しいものが無ければ null */
  takeRemotePose: (nowMs: number) => PoseSample | null;
  /** 音声の自動再生がブロックされたあと、ユーザー操作の中で呼ぶ */
  resumeAudio: () => void;
  getDebugInfo: () => CallDebugInfo;
  dispose: () => void;
}

function toStatsEntries(report: RTCStatsReport): StatsEntry[] {
  const entries: StatsEntry[] = [];
  report.forEach((stat: StatsEntry) => entries.push(stat));
  return entries;
}

/** シグナリング + WebRTC + 相手の映像/音声/姿勢の受信までをまとめる。シーン側のことは知らない */
export function startCall(options: CallOptions): Call {
  let role: Role | null = null;
  let connectionState: string = 'new';
  let roundTripTimeMs: number | null = null;
  let jitterBufferDelayMs: number | null = null;
  let poseBuffer = new PoseDelayBuffer(options.poseDelayMs);
  let isDisposed = false;
  let isErrorShown = false;

  // 送信映像は展開 canvas から取る。canvas 自体は呼び出し側のもの
  const videoTrack = options.faceCanvas.captureStream(VIDEO_CAPTURE_FPS).getVideoTracks()[0];
  if (videoTrack === undefined) throw new Error('顔の映像トラックを作れませんでした');

  const reportError = (context: string, detail: string): void => {
    if (isDisposed) return;
    options.onError(context, detail);
  };

  const sender = new PoseSender((message) => peer.sendPeerMessage(message));

  const playRemoteAudio = (): void => {
    options.remoteAudio.play().then(
      () => options.onAudioBlocked(false),
      (error: unknown) => {
        // 自動再生ブロックはクリックで再開できる。それ以外は握りつぶさず出す
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
          options.onAudioBlocked(true);
          console.warn(AUDIO_PLAY_PROMPT);
          return;
        }
        reportError('相手の音声を再生できませんでした', String(error));
      },
    );
  };

  const attachRemoteTrack = (track: MediaStreamTrack): void => {
    if (track.kind === 'video') {
      options.remoteVideo.srcObject = new MediaStream([track]);
      options.remoteVideo.play().then(
        () => options.onRemoteVideoActive(true),
        (error: unknown) => reportError('相手の映像を再生できませんでした', String(error)),
      );
      return;
    }
    // Chrome は <audio> に繋がない MediaStream の音を鳴らさないことがある（TECH 6.2）
    options.remoteAudio.srcObject = new MediaStream([track]);
    playRemoteAudio();
  };

  const releaseRemote = (): void => {
    options.remoteVideo.srcObject = null;
    options.remoteAudio.srcObject = null;
    options.onRemoteVideoActive(false);
    options.onAudioBlocked(false);
    // 相手の首・口を rest に戻す。溜まっていた古い姿勢は捨てる
    poseBuffer = new PoseDelayBuffer(options.poseDelayMs);
    poseBuffer.push(createLostPoseSample(), performance.now());
  };

  const handlePeerGone = (): void => {
    peer.close();
    releaseRemote();
    connectionState = 'closed';
    roundTripTimeMs = null;
    jitterBufferDelayMs = null;
    sender.reset();
    options.onNotice(PEER_LEFT_NOTICE);
  };

  const handlePeerMessage = (message: PeerMessage): void => {
    const nowMs = performance.now();
    if (message.type === 'pose') poseBuffer.push(decodePose(message), nowMs);
    else if (message.type === 'face:lost') poseBuffer.push(createLostPoseSample(), nowMs);
  };

  const peer: Peer = createPeer({
    videoTrack,
    audioTrack: options.microphoneTrack,
    sendSignal: (payload) => signaling.sendSignal(payload),
    onRemoteTrack: attachRemoteTrack,
    onPeerMessage: handlePeerMessage,
    onConnectionStateChange: (state) => {
      connectionState = state;
    },
    onConnectionFailed: handlePeerGone,
    onError: (reason) => reportError('通話の接続でエラーが起きました', reason),
  });

  const handleServerMessage = (message: ServerMessage): void => {
    if (message.type === 'error') {
      isErrorShown = true;
      reportError('入室できません', describeServerError(message.code));
      return;
    }
    const previousRole = role;
    role = nextRole(role, message);
    if (role !== previousRole) options.onRoleChange(role);
    if (shouldClearNotice(previousRole, message)) options.onNotice(null);
    peer.handleServerMessage(message);
    if (message.type === 'peer-left') handlePeerGone();
  };

  const signaling: Signaling = connectSignaling(buildSignalingUrl(), options.room, {
    onMessage: handleServerMessage,
    onError: (reason) => reportError('シグナリングでエラーが起きました', reason),
    onClose: (info) => {
      // 満室などサーバのエラーを先に出している場合は、その理由を上書きしない
      if (isDisposed || isErrorShown) return;
      reportError('切断されました', describeSignalingClose(info));
    },
  });

  const statsTimer = setInterval(() => {
    void peer
      .getStats()
      .then((report) => {
        if (report === null) return;
        const stats = extractCallStats(toStatsEntries(report));
        roundTripTimeMs = stats.roundTripTimeMs;
        jitterBufferDelayMs = stats.jitterBufferDelayMs;
      })
      .catch((error: unknown) => console.warn('getStats failed', error));
  }, STATS_INTERVAL_MS);

  return {
    sendLocalFace: (face, nowMs) => sender.tick(face, nowMs),
    takeRemotePose: (nowMs) => poseBuffer.take(nowMs),
    resumeAudio: playRemoteAudio,
    getDebugInfo: () => ({ role, connectionState, roundTripTimeMs, jitterBufferDelayMs }),
    dispose: () => {
      isDisposed = true;
      clearInterval(statsTimer);
      signaling.close();
      peer.close();
      options.remoteVideo.srcObject = null;
      options.remoteAudio.srcObject = null;
      // captureStream で作ったトラックだけ止める。マイク・カメラは呼び出し側の持ち物
      videoTrack.stop();
    },
  };
}

function buildSignalingUrl(): string {
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${window.location.host}${SIGNALING_PATH}`;
}
