import type { ServerMessage } from '@tetsuko/shared';
import { describeServerError } from '../app/callLogic';
import { buildSignalingUrl, connectWatchSignaling, type Signaling } from '../net/signaling';
import { createSpectatorReceiver, type SpectatorReceiver } from './spectatorReceiver';
import { describeSpectatorView, type SessionStatus } from './spectatorView';

/** 回線が切れたら自動でつなぎ直す間隔。展示では PC を開きっぱなしにするため */
export const RECONNECT_DELAY_MS = 3_000;

const MUTED_LABEL = '音声: ミュート中（クリックで音を出す）';
const UNMUTED_LABEL = '音声: オン（クリックでミュート）';
const RECONNECTING_MESSAGE = 'サーバとの接続が切れました。つなぎ直しています…';

export interface SpectatorElements {
  root: HTMLElement;
  video: HTMLVideoElement;
  status: HTMLElement;
  muteButton: HTMLButtonElement;
}

export interface SpectatorClient {
  /** 待機画面（QR など）が現在のセッション状態を知るための購読。購読直後にも現在値で呼ばれる */
  onStatusChange: (listener: (status: SessionStatus | null) => void) => void;
  dispose: () => void;
}

/** 観戦者モードの本体。カメラ・マイクは使わず、司会の番組画面と音声を受けて映すだけ */
export function startSpectator(session: string, elements: SpectatorElements): SpectatorClient {
  const { root, video, status: statusElement, muteButton } = elements;
  let signaling: Signaling | null = null;
  let receiver: SpectatorReceiver | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let isDisposed = false;
  // これが入っている間は再接続しない（観戦者が 2 人目、など。つなぎ直しても直らない）
  let fatalMessage: string | null = null;
  let sessionStatus: SessionStatus | null = null;
  let stream: MediaStream | null = null;
  const listeners: ((status: SessionStatus | null) => void)[] = [];

  const render = (): void => {
    if (fatalMessage !== null) {
      video.hidden = true;
      statusElement.hidden = false;
      statusElement.textContent = fatalMessage;
      return;
    }
    const view = describeSpectatorView(sessionStatus, stream !== null);
    video.hidden = view.kind !== 'live';
    statusElement.hidden = view.kind === 'live';
    if (view.kind !== 'live') statusElement.textContent = view.message;
  };

  const setStream = (next: MediaStream | null): void => {
    stream = next;
    if (video.srcObject !== next) video.srcObject = next;
    if (next !== null) {
      video.play().catch((error: unknown) => {
        // 新しい stream への差し替えで前の play() が中断されるのは正常
        if (error instanceof DOMException && error.name === 'AbortError') return;
        console.warn('spectator: video play failed', error);
      });
    }
    render();
  };

  const setStatus = (next: SessionStatus | null): void => {
    sessionStatus = next;
    for (const listener of listeners) listener(next);
    render();
  };

  const handleMessage = (message: ServerMessage): void => {
    if (message.type === 'session-status') {
      setStatus({ host: message.host, guest: message.guest });
      return;
    }
    if (message.type === 'error') {
      fatalMessage = describeServerError(message.code);
      render();
      return;
    }
    receiver?.handleServerMessage(message);
  };

  const scheduleReconnect = (): void => {
    if (isDisposed || fatalMessage !== null) return;
    statusElement.hidden = false;
    video.hidden = true;
    statusElement.textContent = RECONNECTING_MESSAGE;
    reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS);
  };

  function connect(): void {
    reconnectTimer = null;
    const currentReceiver = createSpectatorReceiver({
      sendSignal: (payload) => signaling?.sendSignal(payload),
      onStream: setStream,
      onWarn: (reason) => console.warn(`spectator: ${reason}`),
    });
    receiver = currentReceiver;
    signaling = connectWatchSignaling(buildSignalingUrl(), session, {
      onMessage: handleMessage,
      onError: (reason) => console.warn(`spectator signaling: ${reason}`),
      onClose: () => {
        currentReceiver.close();
        if (receiver === currentReceiver) receiver = null;
        signaling = null;
        setStatus(null);
        scheduleReconnect();
      },
    });
  }

  const renderMuteButton = (): void => {
    muteButton.textContent = video.muted ? MUTED_LABEL : UNMUTED_LABEL;
    muteButton.setAttribute('aria-pressed', String(video.muted));
  };
  // 既定はミュート。スマホのマイクが PC のスピーカーを拾ってエコーになるのを避け、
  // ブラウザの自動再生制限もミュートなら通る
  video.muted = true;
  renderMuteButton();
  muteButton.addEventListener('click', () => {
    video.muted = !video.muted;
    renderMuteButton();
  });

  root.hidden = false;
  setStatus(null);
  connect();

  return {
    onStatusChange: (listener) => {
      listeners.push(listener);
      listener(sessionStatus);
    },
    dispose: () => {
      isDisposed = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      receiver?.close();
      signaling?.close();
    },
  };
}
