import { getYawPitchDegrees, matrixToHeadPose } from '../face/pose';
import { FaceTracker } from '../face/tracker';
import type { TrackerResult } from '../face/tracker';
import { FaceUnwrapper } from '../face/unwrap';

const FPS_WINDOW_MS = 1000;

function requireElement<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`#${id} not found or wrong element type`);
  return element;
}

const video = requireElement('camera', HTMLVideoElement);
const canvas = requireElement('unwrap', HTMLCanvasElement);
const statsElement = requireElement('stats', HTMLDivElement);
const errorElement = requireElement('error', HTMLDivElement);

function showError(context: string, error: unknown): void {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  errorElement.textContent = `${context}\n${detail}`;
  console.error(context, error);
}

async function startCamera(): Promise<void> {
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
  await startCamera();
  const unwrapper = new FaceUnwrapper(canvas);

  let frameCount = 0;
  let windowStartMs = performance.now();
  let fps = 0;

  const tracker = new FaceTracker(video, (result: TrackerResult) => {
    frameCount++;
    const nowMs = performance.now();
    if (nowMs - windowStartMs >= FPS_WINDOW_MS) {
      fps = (frameCount * 1000) / (nowMs - windowStartMs);
      frameCount = 0;
      windowStartMs = nowMs;
    }

    if (result.kind === 'lost') {
      unwrapper.unwrap(video, null, null);
      statsElement.textContent = `face: LOST\ninference fps: ${fps.toFixed(1)}`;
      return;
    }
    const yawPitch = getYawPitchDegrees(matrixToHeadPose(result.matrix).rotation);
    const isDrawn = unwrapper.unwrap(video, result.landmarks, yawPitch);
    statsElement.textContent =
      `yaw: ${yawPitch.yawDeg.toFixed(1)}°  pitch: ${yawPitch.pitchDeg.toFixed(1)}°\n` +
      `unwrap: ${isDrawn ? 'drawn' : 'SKIPPED (kept previous)'}\n` +
      `inference fps: ${fps.toFixed(1)}`;
  });

  try {
    await tracker.start();
  } catch (error) {
    throw new Error(
      `Face Landmarker の初期化に失敗しました（CDN のモデル/wasm 読み込み等）: ${String(error)}`,
      { cause: error },
    );
  }
  window.addEventListener('pagehide', () => {
    tracker.stop();
    unwrapper.dispose();
  });
}

main().catch((error: unknown) => {
  statsElement.textContent = 'failed';
  showError('起動に失敗しました', error);
});
