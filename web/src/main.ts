import { CanvasTexture, type VideoTexture } from 'three';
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
import { createCallStage, type CallStage } from './app/callStage';
import { parseCallRequest } from './app/callLogic';
import { parsePoseDelay } from './app/remotePose';
import { MIC_CONSTRAINTS } from './net/peer';
import { FpsCounter, formatDebugText } from './ui/debugOverlay';
import { showFatalError } from './ui/errorOverlay';

const MIRROR_KEY = 'm';

function requireElement<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`#${id} not found or wrong element type`);
  return element;
}

/** audio を渡すとマイクも同じ許可ダイアログで取る（ルーム通話のとき） */
async function startCamera(
  video: HTMLVideoElement,
  audio?: MediaTrackConstraints,
): Promise<MediaStream> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 1280, height: 720 },
      audio: audio ?? false,
    });
  } catch (error) {
    throw new Error(
      `カメラ${audio ? '・マイク' : ''}を開けませんでした（許可が拒否されたか、デバイスが使えません）: ${String(error)}`,
      { cause: error },
    );
  }
  video.srcObject = stream;
  await video.play();
  return stream;
}

function setNotice(element: HTMLElement, text: string | null): void {
  element.textContent = text ?? '';
  element.hidden = text === null;
}

async function main(): Promise<void> {
  const video = requireElement('camera', HTMLVideoElement);
  const canvas = requireElement('stage', HTMLCanvasElement);
  const debugElement = requireElement('debug', HTMLPreElement);

  const request = parseCallRequest(window.location.search);
  if (request.kind === 'invalid') throw new Error(request.reason);
  const isRoom = request.kind === 'room';

  let studio;
  let unwrapper;
  try {
    studio = createStudioScene(canvas, { seated: isRoom });
    unwrapper = new FaceUnwrapper();
  } catch (error) {
    throw new Error(`WebGL を初期化できませんでした: ${String(error)}`, { cause: error });
  }

  const faceTexture = new CanvasTexture(unwrapper.canvas);
  const faceMeshOptions = {
    maxJawDropCm: resolveMaxJawDropCm(window.location.search),
    mouthStyle: resolveMouthStyle(window.location.search),
    expressionStrength: resolveExpressionStrength(window.location.search),
  };
  // room なしは M0 と同じ 1 体だけのローカル表示。room ありは 2 席のステージ（remote 側は後で用意）
  let localAvatar: {
    apply: (pose: HeadTarget, expression: ExpressionWeights) => void;
    getJawDropCm: () => number;
    dispose: () => void;
  };
  let stage: CallStage | null = null;
  let remoteTexture: VideoTexture | null = null;
  const remoteVideo = requireElement('remote-video', HTMLVideoElement);
  if (isRoom) {
    if (!studio.seatedAvatars) throw new Error('seated スタジオにアバターがありません');
    remoteTexture = createVideoFaceTexture(remoteVideo);
    stage = createCallStage({
      avatars: studio.seatedAvatars,
      localTexture: faceTexture,
      remoteTexture,
      faceMeshOptions,
    });
    const callStage = stage;
    localAvatar = {
      apply: callStage.applyLocal,
      getJawDropCm: callStage.getLocalJawDropCm,
      dispose: callStage.dispose,
    };
  } else {
    const avatar = createPlaceholderAvatar();
    studio.scene.add(avatar);
    const nodes = findRequiredNodes(avatar);
    const faceMesh = createFaceMesh(faceTexture, faceMeshOptions);
    nodes.faceAnchor.add(faceMesh.mesh);
    localAvatar = {
      apply: (pose, expression) => {
        setHeadPose(nodes, pose);
        faceMesh.setExpression(expression);
      },
      getJawDropCm: () => faceMesh.getJawDropCm(),
      dispose: () => faceMesh.dispose(),
    };
  }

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

  const cameraStream = await startCamera(video, isRoom ? MIC_CONSTRAINTS : undefined);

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

  let call: Call | null = null;
  if (request.kind === 'room' && stage !== null) {
    call = connectRoom(request.room, cameraStream, unwrapper.canvas, stage, remoteVideo);
  }
  const activeCall = call;

  const renderLoop = (nowMs: number): void => {
    renderFps.tick(nowMs);
    current = stepTowardTarget(current, target);
    currentExpression = stepExpression(currentExpression, targetExpression);
    localAvatar.apply(current, currentExpression);
    if (activeCall && stage) {
      activeCall.sendLocalFace(
        status === 'LOST' ? null : { target, expression: targetExpression },
        nowMs,
      );
      stage.stepRemote(activeCall.takeRemotePose(nowMs));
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
      jawDropCm: localAvatar.getJawDropCm(),
      status,
      isMirrored,
      call: activeCall?.getDebugInfo(),
    });
    requestAnimationFrame(renderLoop);
  };
  requestAnimationFrame(renderLoop);

  window.addEventListener('pagehide', () => {
    activeCall?.dispose();
    for (const track of cameraStream.getTracks()) track.stop();
    tracker.stop();
    unwrapper.dispose();
    localAvatar.dispose();
    remoteTexture?.dispose();
    faceTexture.dispose();
    studio.dispose();
  });
}

/** 通話の開始と、画面の通知要素・ステージとの結線。判断ロジックは app/call*.ts 側 */
function connectRoom(
  room: string,
  cameraStream: MediaStream,
  faceCanvas: HTMLCanvasElement,
  stage: CallStage,
  remoteVideo: HTMLVideoElement,
): Call {
  const noticeElement = requireElement('notice', HTMLElement);
  const errorElement = requireElement('error', HTMLElement);
  const audioPrompt = requireElement('audio-prompt', HTMLButtonElement);
  const remoteAudio = requireElement('remote-audio', HTMLAudioElement);
  const microphoneTrack = cameraStream.getAudioTracks()[0];
  if (microphoneTrack === undefined) throw new Error('マイクのトラックを取得できませんでした');

  const call = startCall({
    room,
    faceCanvas,
    microphoneTrack,
    poseDelayMs: parsePoseDelay(new URLSearchParams(window.location.search).get('poseDelay')),
    remoteVideo,
    remoteAudio,
    onRoleChange: (role) => stage.setRole(role),
    onRemoteVideoActive: (isActive) => stage.setRemoteVideoActive(isActive),
    onNotice: (text) => setNotice(noticeElement, text),
    onError: (context, detail) => showFatalError(errorElement, context, new Error(detail)),
    onAudioBlocked: (isBlocked) => {
      audioPrompt.hidden = !isBlocked;
    },
  });
  // 自動再生ブロックの解除はユーザー操作の中でしか通らない。画面のどこをクリックしても再開する
  window.addEventListener('pointerdown', () => {
    if (!audioPrompt.hidden) call.resumeAudio();
  });
  return call;
}

main().catch((error: unknown) => {
  const errorElement = document.getElementById('error');
  if (errorElement === null) throw error;
  showFatalError(errorElement, '起動に失敗しました', error);
});
