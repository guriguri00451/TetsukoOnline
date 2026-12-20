import type { GuestLook, PeerMessage, ServerMessage } from '@tetsuko/shared';
import {
  buildSignalingUrl,
  connectQueueSignaling,
  type QueueRequest,
  type QueueSignaling,
} from '../net/signaling';
import { createPeer, VIDEO_CAPTURE_FPS, type Peer } from '../net/peer';
import { createSpectatorSender, type SpectatorSender } from '../net/spectatorSender';
import { extractCallStats, type CallDebugInfo, type StatsEntry } from '../ui/debugOverlay';
import {
  acceptGuestLook,
  AUDIO_PLAY_PROMPT,
  createGuestLookMessage,
  describeServerError,
  describeSignalingClose,
  INITIAL_CALL_STATE,
  PoseSender,
  transitionCall,
  type CallEffect,
  type CallEvent,
  type CallState,
} from './callLogic';
import type { ExpressionWeights } from '../face/expression';
import type { HeadTarget } from './headTarget';
import { createLostPoseSample, decodePose, PoseDelayBuffer, type PoseSample } from './remotePose';

const STATS_INTERVAL_MS = 1000;

export interface CallOptions extends QueueRequest {
  /** 送信する顔の展開 canvas（captureStream で映像トラックにする） */
  faceCanvas: HTMLCanvasElement;
  microphoneTrack: MediaStreamTrack;
  poseDelayMs: number;
  /** 相手の映像用（muted）。VideoTexture の元になる */
  remoteVideo: HTMLVideoElement;
  /** 相手の音声用（ミュートしない） */
  remoteAudio: HTMLAudioElement;
  /** 待機中 / 通話中、役割が変わるたびに呼ばれる */
  onStateChange: (state: CallState) => void;
  /**
   * 通話中に相手の退出・切断（サーバの peer-left）で待機に戻ったときだけ呼ばれる。
   * 自分のスキップ・stop・接続失敗では呼ばれない。司会が抜けて guest→host に変わる場合も呼ばれる
   */
  onPeerLeft?: () => void;
  /** 相手の映像が有効かどうか。false のとき相手のアバターから顔を外す */
  onRemoteVideoActive: (isActive: boolean) => void;
  onError: (context: string, detail: string) => void;
  /** DataChannel が開いた（番組の開始合図） */
  onChannelOpen?: () => void;
  /** 番組用の PeerMessage（show:segment / show:topic / camera / guest:profile）。向きの検証は受け側 */
  onShowMessage?: (message: ShowPeerMessage) => void;
  /** ゲストとして送る自分の見た目。チャネル open 直後に 1 回送る（司会では送らない） */
  getOwnLook?: () => GuestLook;
  /** 司会が受けたゲストの見た目（guest:look）。向きの検証は call 側でする */
  onGuestLook?: (look: GuestLook) => void;
  /** 録画の同意（rec:consent / rec:decision）。向きの検証は受け側 */
  onRecMessage?: (message: RecPeerMessage) => void;
  /**
   * 相手が抜けた・スキップしたあと待機キューに並び直すか。false のあいだは並ばない
   * （録画があると保存画面を先に出すため、裏で次の人とマッチさせない）。省略時は並ぶ
   */
  shouldRequeue?: () => boolean;
  /**
   * 司会だけ：観戦者へ送る番組画面と音声（省略すると観戦者とはつながらない）。
   * 観戦者が来ている間 true になる onActiveChange で、合成 canvas を描くかを決める
   */
  spectator?: {
    videoTrack: MediaStreamTrack;
    audioTrack: MediaStreamTrack;
    onActiveChange: (isActive: boolean) => void;
  };
  /** 自動再生がブロックされ、クリックが要る間 true */
  onAudioBlocked: (isBlocked: boolean) => void;
}

export type ShowPeerMessage = Extract<
  PeerMessage,
  { type: 'show:segment' | 'show:topic' | 'camera' | 'guest:profile' | 'caption:live' }
>;

export type RecPeerMessage = Extract<PeerMessage, { type: 'rec:consent' | 'rec:decision' }>;

function isRecMessage(message: PeerMessage): message is RecPeerMessage {
  return message.type === 'rec:consent' || message.type === 'rec:decision';
}

const SHOW_MESSAGE_TYPES: readonly PeerMessage['type'][] = [
  'show:segment',
  'show:topic',
  'camera',
  'guest:profile',
  'caption:live',
];

function isShowMessage(message: PeerMessage): message is ShowPeerMessage {
  return SHOW_MESSAGE_TYPES.includes(message.type);
}

export interface Call {
  /** 開いていないチャネルへは送れず false */
  sendPeerMessage: (message: PeerMessage) => boolean;
  /** 相手の音声（音量解析用）。未受信・切断後は null */
  getRemoteAudioStream: () => MediaStream | null;
  sendLocalFace: (
    face: { target: HeadTarget; expression: ExpressionWeights } | null,
    nowMs: number,
  ) => void;
  takeRemotePose: (nowMs: number) => PoseSample | null;
  resumeAudio: () => void;
  getDebugInfo: () => CallDebugInfo;
  /** 観戦者が司会とつながっている間 true（司会のみ） */
  hasSpectator: () => boolean;
  /** 今の相手を外して待機キューに並び直す */
  skip: () => void;
  /** 待機をやめる（以後 queue は送らない）。ソケットは dispose まで開いたまま */
  stop: () => void;
  dispose: () => void;
}

function toStatsEntries(report: RTCStatsReport): StatsEntry[] {
  const entries: StatsEntry[] = [];
  report.forEach((stat: StatsEntry) => entries.push(stat));
  return entries;
}

/** 待機キュー方式の通話。シグナリング + WebRTC + 相手の映像/音声/姿勢の受信までをまとめる */
export function startCall(options: CallOptions): Call {
  let callState: CallState = INITIAL_CALL_STATE;
  let connectionState: string = 'new';
  let roundTripTimeMs: number | null = null;
  let jitterBufferDelayMs: number | null = null;
  let poseBuffer = new PoseDelayBuffer(options.poseDelayMs);
  let isDisposed = false;
  let isErrorShown = false;
  let remoteAudioStream: MediaStream | null = null;

  const videoTrack = options.faceCanvas.captureStream(VIDEO_CAPTURE_FPS).getVideoTracks()[0];
  if (videoTrack === undefined) throw new Error('顔の映像トラックを作れませんでした');

  const reportError = (context: string, detail: string): void => {
    if (isDisposed) return;
    options.onError(context, detail);
  };

  const sender = new PoseSender((message) => peer.sendPeerMessage(message));

  // play() の完了前に srcObject を差し替えると前の play() が AbortError で reject される。
  // 後から呼んだ play() が結果を報告するので、置き換えられた側はエラー扱いにしない
  const isSupersededPlay = (error: unknown): boolean =>
    error instanceof DOMException && error.name === 'AbortError';

  const playRemoteAudio = (): void => {
    options.remoteAudio.play().then(
      () => options.onAudioBlocked(false),
      (error: unknown) => {
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
          options.onAudioBlocked(true);
          console.warn(AUDIO_PLAY_PROMPT);
          return;
        }
        if (isSupersededPlay(error)) return;
        reportError('相手の音声を再生できませんでした', String(error));
      },
    );
  };

  const attachRemoteTrack = (track: MediaStreamTrack): void => {
    if (track.kind === 'video') {
      options.remoteVideo.srcObject = new MediaStream([track]);
      options.remoteVideo.play().then(
        () => options.onRemoteVideoActive(true),
        (error: unknown) => {
          if (isSupersededPlay(error)) return;
          reportError('相手の映像を再生できませんでした', String(error));
        },
      );
      return;
    }
    // Chrome は <audio> に繋がない MediaStream の音を鳴らさないことがある（TECH 6.2）
    remoteAudioStream = new MediaStream([track]);
    options.remoteAudio.srcObject = remoteAudioStream;
    playRemoteAudio();
  };

  const releasePeer = (): void => {
    peer.close();
    options.remoteVideo.srcObject = null;
    options.remoteAudio.srcObject = null;
    remoteAudioStream = null;
    options.onRemoteVideoActive(false);
    options.onAudioBlocked(false);
    // 相手の首・口を rest に戻す。溜まっていた古い姿勢は捨てる
    poseBuffer = new PoseDelayBuffer(options.poseDelayMs);
    poseBuffer.push(createLostPoseSample(), performance.now());
    connectionState = 'closed';
    roundTripTimeMs = null;
    jitterBufferDelayMs = null;
    sender.reset();
  };

  const runEffect = (effect: CallEffect): void => {
    switch (effect) {
      case 'send-leave':
        signaling.leave();
        return;
      case 'send-queue':
        if (options.shouldRequeue?.() === false) return;
        signaling.requeue();
        return;
      case 'release-peer':
        releasePeer();
        return;
      case 'notify-peer-left':
        options.onPeerLeft?.();
        return;
    }
  };

  const dispatch = (event: CallEvent): void => {
    const transition = transitionCall(callState, event);
    const hasChanged =
      transition.state.phase !== callState.phase || transition.state.role !== callState.role;
    callState = transition.state;
    for (const effect of transition.effects) runEffect(effect);
    if (hasChanged) options.onStateChange(callState);
  };

  const handlePeerMessage = (message: PeerMessage): void => {
    const nowMs = performance.now();
    if (message.type === 'pose') poseBuffer.push(decodePose(message), nowMs);
    else if (message.type === 'face:lost') poseBuffer.push(createLostPoseSample(), nowMs);
    else if (message.type === 'guest:look') {
      const look = acceptGuestLook(callState.role, message);
      if (look !== null) options.onGuestLook?.(look);
    } else if (isRecMessage(message)) options.onRecMessage?.(message);
    else if (isShowMessage(message)) options.onShowMessage?.(message);
  };

  const peer: Peer = createPeer({
    // URL に ?relay=1 を付けたときだけ TURN 固定。LAN 内で P2P が通らない環境の確認用
    forceRelay: new URLSearchParams(globalThis.location?.search).get('relay') === '1',
    videoTrack,
    audioTrack: options.microphoneTrack,
    sendSignal: (payload) => signaling.sendSignal(payload),
    onRemoteTrack: attachRemoteTrack,
    onPeerMessage: handlePeerMessage,
    onChannelOpen: () => {
      // 番組開始の合図より先に送る（司会が描画前に見た目を知れるように）
      if (options.getOwnLook !== undefined) {
        const lookMessage = createGuestLookMessage(
          callState.role,
          options.getOwnLook(),
          performance.now(),
        );
        if (lookMessage !== null) peer.sendPeerMessage(lookMessage);
      }
      options.onChannelOpen?.();
    },
    onConnectionStateChange: (state) => {
      connectionState = state;
    },
    onConnectionFailed: () => dispatch({ type: 'connection-failed' }),
    onError: (reason) => reportError('通話の接続でエラーが起きました', reason),
  });

  const spectatorSender: SpectatorSender | null =
    options.spectator === undefined
      ? null
      : createSpectatorSender({
          videoTrack: options.spectator.videoTrack,
          audioTrack: options.spectator.audioTrack,
          sendSignal: (payload) => signaling.sendSignal(payload, 'spectator'),
          onActiveChange: options.spectator.onActiveChange,
          onWarn: (reason) => console.warn(reason),
        });

  const handleServerMessage = (message: ServerMessage): void => {
    // 観戦者との接続は組の相手とは別系統。ここで処理したものは通話の状態に影響させない
    if (spectatorSender?.handleServerMessage(message)) return;
    if (message.type === 'error') {
      isErrorShown = true;
      reportError('待機できません', describeServerError(message.code));
      return;
    }
    // 状態遷移（release-peer で peer を閉じる）→ peer の順。matched の offer は閉じたあとに作られる
    dispatch({ type: 'server', message });
    if (callState.phase !== 'stopped') peer.handleServerMessage(message);
  };

  const signaling: QueueSignaling = connectQueueSignaling(
    buildSignalingUrl(),
    { role: options.role, session: options.session },
    {
      onMessage: handleServerMessage,
      onError: (reason) => reportError('シグナリングでエラーが起きました', reason),
      onClose: (info) => {
        if (isDisposed || isErrorShown) return;
        reportError('切断されました', describeSignalingClose(info));
      },
    },
  );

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
    sendPeerMessage: (message) => peer.sendPeerMessage(message),
    getRemoteAudioStream: () => remoteAudioStream,
    sendLocalFace: (face, nowMs) => sender.tick(face, nowMs),
    takeRemotePose: (nowMs) => poseBuffer.take(nowMs),
    resumeAudio: playRemoteAudio,
    getDebugInfo: () => ({
      isInCall: callState.phase === 'in-call',
      role: callState.role,
      connectionState,
      roundTripTimeMs,
      jitterBufferDelayMs,
    }),
    hasSpectator: () => spectatorSender?.isActive() ?? false,
    skip: () => dispatch({ type: 'skip' }),
    stop: () => dispatch({ type: 'stop' }),
    dispose: () => {
      isDisposed = true;
      clearInterval(statsTimer);
      signaling.close();
      peer.close();
      spectatorSender?.close();
      options.remoteVideo.srcObject = null;
      options.remoteAudio.srcObject = null;
      // captureStream で作ったトラックだけ止める。マイク・カメラは呼び出し側の持ち物
      videoTrack.stop();
    },
  };
}
