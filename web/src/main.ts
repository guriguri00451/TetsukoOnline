import { CanvasTexture } from 'three';
import {
  computeHeadTarget,
  createLostTarget,
  createRestTarget,
  determineFaceStatus,
  stepTowardTarget,
  type FaceStatus,
  type HeadTarget,
  type TranslationBaseline,
} from './app/headTarget';
import { LOST_EXPRESSION, stepExpression } from './app/expression';
import type { ExpressionWeights } from './face/expression';
import { FaceTracker } from './face/tracker';
import { FaceUnwrapper } from './face/unwrap';
import {
  createFaceMesh,
  createPlaceholderAvatar,
  createStudioScene,
  createVideoFaceTexture,
  findRequiredNodes,
  resolveExpressionStrength,
  resolveMaxJawDropCm,
  resolveMouthStyle,
  setHeadPose,
} from './studio';
import { startCall, type Call } from './app/call';
import {
  createAudioLevelReaderFactory,
  LevelMonitor,
  loadShowAssets,
  type ShowAssets,
} from './app/showAssets';
import { parseShowSpeed, ShowRunner, type ShowDebugInfo } from './app/showRunner';
import {
  getShowOverlay,
  hideShowOverlay,
  onSkipClick,
  onTopicChoose,
  renderShowOverlay,
} from './ui/showOverlay';
import type { CallState } from './app/callLogic';
import { createCallStage, type CallStage } from './app/callStage';
import { parsePoseDelay } from './app/remotePose';
import { MIC_CONSTRAINTS } from './net/peer';
import { FpsCounter, formatDebugText } from './ui/debugOverlay';
import { showFatalError } from './ui/errorOverlay';
import type { Role } from '@tetsuko/shared';
import type { CameraCut } from './show/cameraDirector';
import type { GuestProfile } from './ui/lobbyForm';
import {
  getLobbyScreen,
  parseLobbyRole,
  setLobbyState,
  syncLobbyForm,
  waitingMessage,
} from './ui/lobbyScreen';

const MIRROR_KEY = 'm';

function requireElement<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`#${id} not found or wrong element type`);
  return element;
}

async function startCamera(video: HTMLVideoElement): Promise<MediaStream> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 1280, height: 720 },
      audio: false,
    });
  } catch (error) {
    throw new Error(
      `カメラを開けませんでした（許可が拒否されたか、デバイスが使えません）: ${String(error)}`,
      { cause: error },
    );
  }
  video.srcObject = stream;
  await video.play();
  return stream;
}

/** 待機ボタンを押したときに初めて取る。拒否は理由付きで呼び出し側に伝える */
async function startMicrophone(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: MIC_CONSTRAINTS, video: false });
  } catch (error) {
    throw new Error(
      `マイクを開けませんでした（許可が拒否されたか、デバイスが使えません）: ${String(error)}`,
      { cause: error },
    );
  }
}

function setNotice(element: HTMLElement, text: string | null): void {
  element.textContent = text ?? '';
  element.hidden = text === null;
}

async function main(): Promise<void> {
  const video = requireElement('camera', HTMLVideoElement);
  const canvas = requireElement('stage', HTMLCanvasElement);
  const debugElement = requireElement('debug', HTMLPreElement);

  let studio;
  let unwrapper;
  try {
    // 席とステージは最初から作り、トップでは隠してカメラを 1 体用にする
    studio = createStudioScene(canvas, { seated: true });
    unwrapper = new FaceUnwrapper();
  } catch (error) {
    throw new Error(`WebGL を初期化できませんでした: ${String(error)}`, { cause: error });
  }
  studio.setSeatsVisible(false);

  const faceTexture = new CanvasTexture(unwrapper.canvas);
  const faceMeshOptions = {
    maxJawDropCm: resolveMaxJawDropCm(window.location.search),
    mouthStyle: resolveMouthStyle(window.location.search),
    expressionStrength: resolveExpressionStrength(window.location.search),
  };
  // トップ（M0 と同じ 1 体のプレビュー）と 2 席のステージを両方持ち、表示だけ切り替える
  if (!studio.seatedAvatars) throw new Error('seated スタジオにアバターがありません');
  const remoteVideo = requireElement('remote-video', HTMLVideoElement);
  const remoteTexture = createVideoFaceTexture(remoteVideo);
  const stage = createCallStage({
    avatars: studio.seatedAvatars,
    localTexture: faceTexture,
    remoteTexture,
    faceMeshOptions,
  });
  const previewAvatar = createPlaceholderAvatar();
  studio.scene.add(previewAvatar);
  const previewNodes = findRequiredNodes(previewAvatar);
  const previewFaceMesh = createFaceMesh(faceTexture, faceMeshOptions);
  previewNodes.faceAnchor.add(previewFaceMesh.mesh);

  const resize = (): void => studio.resize(window.innerWidth, window.innerHeight);
  resize();
  window.addEventListener('resize', resize);

  // 鏡像は表示（CSS）だけにかける。姿勢・展開のデータ側には触れない（TECH 3.2）
  let isMirrored = false;
  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== MIRROR_KEY || event.repeat) return;
    isMirrored = !isMirrored;
    canvas.style.transform = isMirrored ? 'scaleX(-1)' : '';
  });

  const cameraStream = await startCamera(video);

  let target: HeadTarget = createRestTarget();
  let current: HeadTarget = createRestTarget();
  let baseline: TranslationBaseline = null;
  let targetExpression: ExpressionWeights = LOST_EXPRESSION;
  let currentExpression: ExpressionWeights = LOST_EXPRESSION;
  let status: FaceStatus = 'LOST';
  let yawDeg: number | null = null;
  let pitchDeg: number | null = null;
  const inferenceFps = new FpsCounter();
  const renderFps = new FpsCounter();

  const tracker = new FaceTracker(video, (result, sourceVideo) => {
    inferenceFps.tick(performance.now());
    if (result.kind === 'lost') {
      target = createLostTarget();
      targetExpression = LOST_EXPRESSION;
      // 再検出時に基準を取り直す（ロスト中の移動でアバターが跳ねないように）
      baseline = null;
      status = determineFaceStatus(false, false);
      yawDeg = null;
      pitchDeg = null;
      return;
    }
    const computed = computeHeadTarget(result.matrix, baseline);
    baseline = computed.baseline;
    // unwrap() の戻り値に関わらず、顔が見えている間は姿勢を更新する
    target = computed.target;
    targetExpression = result.expression;
    yawDeg = computed.yawDeg;
    pitchDeg = computed.pitchDeg;
    const isDrawn = unwrapper.unwrap(sourceVideo, result.landmarks, {
      yawDeg: computed.yawDeg,
      pitchDeg: computed.pitchDeg,
    });
    // 描かなかったフレームは前回の絵のままなので、テクスチャを再アップロードしない
    if (isDrawn) faceTexture.needsUpdate = true;
    status = determineFaceStatus(true, isDrawn);
  });

  try {
    await tracker.start();
  } catch (error) {
    throw new Error(
      `Face Landmarker の初期化に失敗しました（モデル/wasm の読み込み等）: ${String(error)}`,
      { cause: error },
    );
  }

  const session = createSession({
    stage,
    studio,
    previewAvatar,
    faceCanvas: unwrapper.canvas,
    remoteVideo,
  });

  const renderLoop = (nowMs: number): void => {
    renderFps.tick(nowMs);
    current = stepTowardTarget(current, target);
    currentExpression = stepExpression(currentExpression, targetExpression);
    const activeCall = session.getCall();
    session.tickShow(performance.now());
    if (activeCall) {
      stage.applyLocal(current, currentExpression);
      activeCall.sendLocalFace(
        status === 'LOST' ? null : { target, expression: targetExpression },
        nowMs,
      );
      stage.stepRemote(activeCall.takeRemotePose(nowMs));
    } else {
      setHeadPose(previewNodes, current);
      previewFaceMesh.setExpression(currentExpression);
    }
    studio.render();
    debugElement.textContent = formatDebugText({
      inferenceFps: inferenceFps.fps,
      renderFps: renderFps.fps,
      yawDeg,
      pitchDeg,
      jawOpen: currentExpression.jawOpen,
      mouthPucker: currentExpression.mouthPucker,
      mouthSmile: currentExpression.mouthSmile,
      jawDropCm: activeCall ? stage.getLocalJawDropCm() : previewFaceMesh.getJawDropCm(),
      status,
      isMirrored,
      call: activeCall?.getDebugInfo(),
      show: session.getShowDebugInfo() ?? undefined,
    });
    requestAnimationFrame(renderLoop);
  };
  requestAnimationFrame(renderLoop);

  window.addEventListener('pagehide', () => {
    session.dispose();
    for (const track of cameraStream.getTracks()) track.stop();
    tracker.stop();
    unwrapper.dispose();
    stage.dispose();
    previewFaceMesh.dispose();
    remoteTexture.dispose();
    faceTexture.dispose();
    studio.dispose();
  });
}

interface SessionOptions {
  stage: CallStage;
  studio: {
    setSeatsVisible: (isVisible: boolean) => void;
    setCameraCut: (cut: CameraCut) => void;
  };
  previewAvatar: { visible: boolean };
  faceCanvas: HTMLCanvasElement;
  remoteVideo: HTMLVideoElement;
}

interface Session {
  getCall: () => Call | null;
  /** ゲストで待機中の検証済みプロフィール（司会は null） */
  getGuestProfile: () => GuestProfile | null;
  /** 毎フレーム呼ぶ。番組の時計を進め、司会は音量を読んで自動カメラへ渡す */
  tickShow: (nowMs: number) => void;
  getShowDebugInfo: () => ShowDebugInfo | null;
  dispose: () => void;
}

/**
 * トップ（役割ボタン）→ 待機 → 通話 → スキップで待機、の画面遷移と通話の開始・終了。
 * 役割は選んだまま変わらない（相手の役割の人が来るまで待ち続ける）。
 */
function createSession(options: SessionOptions): Session {
  const lobby = getLobbyScreen();
  const noticeElement = requireElement('notice', HTMLElement);
  const errorElement = requireElement('error', HTMLElement);
  const audioPrompt = requireElement('audio-prompt', HTMLButtonElement);
  const remoteAudio = requireElement('remote-audio', HTMLAudioElement);

  let call: Call | null = null;
  let microphone: MediaStream | null = null;
  let isStarting = false;

  const showOverlay = getShowOverlay();
  // 倍速は開発ビルドの司会だけ（ゲストは司会の show:segment に従う）
  const showSpeed = parseShowSpeed(
    new URLSearchParams(window.location.search).get('showSpeed'),
    import.meta.env.DEV,
  );
  let audioContext: AudioContext | null = null;
  let runner: ShowRunner | null = null;
  let levelMonitor: LevelMonitor | null = null;

  // ゲストで待機するときの検証済みプロフィール。DataChannel が開いたら司会へ送る
  let guestProfile: GuestProfile | null = null;

  // マイク許可待ちの間に二重に押されないようにする（ゲストボタンは入力が不正でも止まる）
  const setButtonsDisabled = (isDisabled: boolean): void => {
    syncLobbyForm(lobby, isDisabled);
  };

  const showTop = (): void => {
    options.studio.setSeatsVisible(false);
    options.previewAvatar.visible = true;
    setLobbyState(lobby, 'form');
    setNotice(noticeElement, null);
    setButtonsDisabled(false);
  };

  const applyState = (state: CallState): void => {
    options.stage.setRole(state.role);
    if (state.phase === 'in-call') {
      setLobbyState(lobby, 'in-call');
      setNotice(noticeElement, null);
    } else {
      setLobbyState(lobby, 'waiting');
      setNotice(noticeElement, null);
      // 司会がエンディングの終わりで先に leave すると、ゲストには退出として届く。番組の終わりとして扱う
      if (runner?.isInFinalSegment()) finishShow();
      else runner?.reset();
    }
  };

  // 両者とも leave してトップへ戻る（待機には戻らない）
  const finishShow = (): void => {
    const finishedCall = call;
    if (finishedCall === null) return;
    runner?.reset();
    finishedCall.stop();
    endCall();
    showTop();
  };

  const endCall = (): void => {
    runner?.reset();
    runner = null;
    levelMonitor?.dispose();
    levelMonitor = null;
    void audioContext?.close();
    audioContext = null;
    call?.dispose();
    call = null;
    if (microphone) for (const track of microphone.getTracks()) track.stop();
    microphone = null;
    options.stage.setRemoteVideoActive(false);
  };

  const createRunner = (role: Role, assets: ShowAssets): ShowRunner =>
    new ShowRunner({
      role,
      topics: assets.topics,
      random: Math.random,
      speed: showSpeed,
      canSkip: import.meta.env.DEV,
      ownProfile: role === 'guest' ? guestProfile : null,
      outputs: {
        media: assets.media,
        scene: options.studio,
        overlay: {
          render: (state) => renderShowOverlay(showOverlay, state),
          hide: () => hideShowOverlay(showOverlay),
        },
        send: (message) => call?.sendPeerMessage(message) ?? false,
        onFinished: finishShow,
      },
    });

  const begin = async (role: Role): Promise<void> => {
    isStarting = true;
    setButtonsDisabled(true);
    try {
      // 自動再生の制約のため、クリックと同じ同期区間で作る（await より前）
      const context = new AudioContext();
      audioContext = context;
      await context.resume();
      const assets = await loadShowAssets(context);
      microphone = await startMicrophone();
      const microphoneTrack = microphone.getAudioTracks()[0];
      if (microphoneTrack === undefined) throw new Error('マイクのトラックを取得できませんでした');
      options.previewAvatar.visible = false;
      options.studio.setSeatsVisible(true);
      lobby.waitingText.textContent = waitingMessage(role);
      setLobbyState(lobby, 'waiting');
      runner = createRunner(role, assets);
      if (role === 'host') {
        levelMonitor = new LevelMonitor(microphone, createAudioLevelReaderFactory(context));
      }
      call = startCall({
        role,
        faceCanvas: options.faceCanvas,
        microphoneTrack,
        poseDelayMs: parsePoseDelay(new URLSearchParams(window.location.search).get('poseDelay')),
        remoteVideo: options.remoteVideo,
        remoteAudio,
        onStateChange: applyState,
        onRemoteVideoActive: (isActive) => options.stage.setRemoteVideoActive(isActive),
        onError: (context, detail) => showFatalError(errorElement, context, new Error(detail)),
        onAudioBlocked: (isBlocked) => {
          audioPrompt.hidden = !isBlocked;
        },
        onChannelOpen: () => runner?.start(performance.now()),
        onShowMessage: (message) => runner?.receive(message, performance.now()),
      });
    } catch (error) {
      endCall();
      showTop();
      showFatalError(errorElement, '待機を始められませんでした', error);
    } finally {
      isStarting = false;
    }
  };

  lobby.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const submitter = event.submitter;
    const role = parseLobbyRole(submitter instanceof HTMLButtonElement ? submitter.value : null);
    if (role === null || isStarting || call !== null) return;
    if (role === 'guest') {
      const result = syncLobbyForm(lobby, false);
      if (!result.ok) return;
      guestProfile = result.value;
    } else {
      guestProfile = null;
    }
    errorElement.hidden = true;
    void begin(role);
  });
  lobby.form.addEventListener('input', () => syncLobbyForm(lobby, isStarting));
  lobby.cancelButton.addEventListener('click', () => {
    call?.stop();
    endCall();
    showTop();
  });
  onSkipClick(showOverlay, () => runner?.skipSegment(performance.now()));
  onTopicChoose(showOverlay, (topicId) => runner?.selectTopic(topicId, performance.now()));
  lobby.skipButton.addEventListener('click', () => call?.skip());
  // 自動再生ブロックの解除はユーザー操作の中でしか通らない。画面のどこをクリックしても再開する
  window.addEventListener('pointerdown', () => {
    if (!audioPrompt.hidden) call?.resumeAudio();
  });

  showTop();
  return {
    getCall: () => call,
    getGuestProfile: () => guestProfile,
    tickShow: (nowMs) => {
      const activeRunner = runner;
      if (activeRunner === null) return;
      activeRunner.tick(nowMs);
      if (levelMonitor === null || call === null) return;
      const { ownLevel, remoteLevel } = levelMonitor.read(call.getRemoteAudioStream());
      activeRunner.levels(ownLevel, remoteLevel, nowMs);
    },
    getShowDebugInfo: () => runner?.getDebugInfo() ?? null,
    dispose: () => {
      endCall();
    },
  };
}

main().catch((error: unknown) => {
  const errorElement = document.getElementById('error');
  if (errorElement === null) throw error;
  showFatalError(errorElement, '起動に失敗しました', error);
});
