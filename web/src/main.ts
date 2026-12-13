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
  findRequiredNodes,
  resolveExpressionStrength,
  resolveMaxJawDropCm,
  resolveMouthStyle,
  setHeadPose,
} from './studio';
import { FpsCounter, formatDebugText } from './ui/debugOverlay';
import { showFatalError } from './ui/errorOverlay';

const MIRROR_KEY = 'm';

function requireElement<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`#${id} not found or wrong element type`);
  return element;
}

async function startCamera(video: HTMLVideoElement): Promise<void> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
  } catch (error) {
    throw new Error(
      `カメラを開けませんでした（許可が拒否されたか、カメラが使えません）: ${String(error)}`,
      { cause: error },
    );
  }
  video.srcObject = stream;
  await video.play();
}

async function main(): Promise<void> {
  const video = requireElement('camera', HTMLVideoElement);
  const canvas = requireElement('stage', HTMLCanvasElement);
  const debugElement = requireElement('debug', HTMLPreElement);

  let studio;
  let unwrapper;
  try {
    studio = createStudioScene(canvas);
    unwrapper = new FaceUnwrapper();
  } catch (error) {
    throw new Error(`WebGL を初期化できませんでした: ${String(error)}`, { cause: error });
  }

  const avatar = createPlaceholderAvatar();
  studio.scene.add(avatar);
  const nodes = findRequiredNodes(avatar);
  const faceTexture = new CanvasTexture(unwrapper.canvas);
  const faceMesh = createFaceMesh(faceTexture, {
    maxJawDropCm: resolveMaxJawDropCm(window.location.search),
    mouthStyle: resolveMouthStyle(window.location.search),
    expressionStrength: resolveExpressionStrength(window.location.search),
  });
  nodes.faceAnchor.add(faceMesh.mesh);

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

  await startCamera(video);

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

  const renderLoop = (nowMs: number): void => {
    renderFps.tick(nowMs);
    current = stepTowardTarget(current, target);
    setHeadPose(nodes, current);
    currentExpression = stepExpression(currentExpression, targetExpression);
    faceMesh.setExpression(currentExpression);
    studio.render();
    debugElement.textContent = formatDebugText({
      inferenceFps: inferenceFps.fps,
      renderFps: renderFps.fps,
      yawDeg,
      pitchDeg,
      jawOpen: currentExpression.jawOpen,
      mouthPucker: currentExpression.mouthPucker,
      mouthSmile: currentExpression.mouthSmile,
      jawDropCm: faceMesh.getJawDropCm(),
      status,
      isMirrored,
    });
    requestAnimationFrame(renderLoop);
  };
  requestAnimationFrame(renderLoop);

  window.addEventListener('pagehide', () => {
    tracker.stop();
    unwrapper.dispose();
    faceMesh.dispose();
    faceTexture.dispose();
    studio.dispose();
  });
}

main().catch((error: unknown) => {
  const errorElement = document.getElementById('error');
  if (errorElement === null) throw error;
  showFatalError(errorElement, '起動に失敗しました', error);
});
