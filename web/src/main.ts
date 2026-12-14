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
import type { CallState } from './app/callLogic';
import { createCallStage, type CallStage } from './app/callStage';
import { parsePoseDelay } from './app/remotePose';
import { MIC_CONSTRAINTS } from './net/peer';
import { FpsCounter, formatDebugText } from './ui/debugOverlay';
import { showFatalError } from './ui/errorOverlay';
import { validateLobbyForm, type LobbyFormValue } from './ui/lobbyForm';
import { getLobbyScreen, setLobbyState, showLobbyErrors } from './ui/lobbyScreen';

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

/** 「待機する」を押したときに初めて取る。拒否は理由付きで呼び出し側に伝える */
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
  studio: { setSeatsVisible: (isVisible: boolean) => void };
  previewAvatar: { visible: boolean };
  faceCanvas: HTMLCanvasElement;
  remoteVideo: HTMLVideoElement;
}

interface Session {
  getCall: () => Call | null;
  /** 検証済みのプロフィール。M3 で送る */
  getProfile: () => LobbyFormValue | null;
  dispose: () => void;
}

/**
 * トップ（フォーム）→ 待機 → 通話 → スキップで待機、の画面遷移と通話の開始・終了。
 * プロフィールは検証済みの値を手元に持つだけで、送信は M3。
 */
function createSession(options: SessionOptions): Session {
  const lobby = getLobbyScreen();
  const noticeElement = requireElement('notice', HTMLElement);
  const errorElement = requireElement('error', HTMLElement);
  const audioPrompt = requireElement('audio-prompt', HTMLButtonElement);
  const remoteAudio = requireElement('remote-audio', HTMLAudioElement);
  const submitButton = requireElement('lobby-submit', HTMLButtonElement);

  let call: Call | null = null;
  let microphone: MediaStream | null = null;
  let isStarting = false;
  // いまは保持するだけ（送信は M3）
  let profile: LobbyFormValue | null = null;

  const readForm = (): ReturnType<typeof validateLobbyForm> => {
    const data = new FormData(lobby.form);
    const text = (key: string): string => String(data.get(key) ?? '');
    return validateLobbyForm({
      role: data.get('role') === null ? null : text('role'),
      recording: data.get('recording') === null ? null : text('recording'),
      name: text('name'),
      title: text('title'),
      topic: text('topic'),
    });
  };

  // 入力のたびに検証し、押せない理由を出す（呼び名が空のとき等）
  const refreshForm = (): void => {
    const result = readForm();
    submitButton.disabled = !result.ok || isStarting;
    showLobbyErrors(lobby, result.ok ? [] : result.errors);
  };

  const showTop = (): void => {
    options.studio.setSeatsVisible(false);
    options.previewAvatar.visible = true;
    setLobbyState(lobby, 'form');
    setNotice(noticeElement, null);
    refreshForm();
  };

  const applyState = (state: CallState): void => {
    options.stage.setRole(state.role);
    if (state.phase === 'in-call') {
      setLobbyState(lobby, 'in-call');
      setNotice(noticeElement, null);
    } else {
      setLobbyState(lobby, 'waiting');
      setNotice(noticeElement, null);
    }
  };

  const endCall = (): void => {
    call?.dispose();
    call = null;
    if (microphone) for (const track of microphone.getTracks()) track.stop();
    microphone = null;
    options.stage.setRemoteVideoActive(false);
  };

  const begin = async (value: LobbyFormValue): Promise<void> => {
    isStarting = true;
    refreshForm();
    try {
      microphone = await startMicrophone();
      const microphoneTrack = microphone.getAudioTracks()[0];
      if (microphoneTrack === undefined) throw new Error('マイクのトラックを取得できませんでした');
      profile = value;
      options.previewAvatar.visible = false;
      options.studio.setSeatsVisible(true);
      setLobbyState(lobby, 'waiting');
      call = startCall({
        preference: value.role,
        isRecordingOk: value.isRecordingAllowed,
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
      });
    } catch (error) {
      endCall();
      showTop();
      showFatalError(errorElement, '待機を始められませんでした', error);
    } finally {
      isStarting = false;
    }
  };

  lobby.form.addEventListener('input', refreshForm);
  lobby.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = readForm();
    if (!result.ok || isStarting || call !== null) return;
    errorElement.hidden = true;
    void begin(result.value);
  });
  lobby.cancelButton.addEventListener('click', () => {
    call?.stop();
    endCall();
    showTop();
  });
  lobby.skipButton.addEventListener('click', () => call?.skip());
  // 自動再生ブロックの解除はユーザー操作の中でしか通らない。画面のどこをクリックしても再開する
  window.addEventListener('pointerdown', () => {
    if (!audioPrompt.hidden) call?.resumeAudio();
  });

  showTop();
  return {
    getCall: () => call,
    getProfile: () => profile,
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
