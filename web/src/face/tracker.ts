import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { extractExpression, type ExpressionWeights } from './expression';
import { FACE_LANDMARKER_MODEL_URL, MEDIAPIPE_WASM_URL } from './mediapipeConfig';

export type TrackerResult =
  | {
      kind: 'face';
      /** 478 点（虹彩を含む）。正規化座標・左上原点・y 下向き */
      landmarks: readonly NormalizedLandmark[];
      /** facialTransformationMatrixes[0].data（4x4・列優先・cm）。pose.ts の matrixToHeadPose に渡す */
      matrix: readonly number[];
      /** 口まわりの blendshape 3 つ（各 0〜1）。メッシュの変形に使う（SPEC 5 章） */
      expression: ExpressionWeights;
    }
  | { kind: 'lost' };

/**
 * 推論に使った video フレームをそのまま渡す。コールバック内で unwrap(video, ...) を同期的に呼べば
 * 推論と描画が同じカメラフレームになる（ずれ防止。TECH 3.2）。
 */
export type TrackerCallback = (result: TrackerResult, video: HTMLVideoElement) => void;

export type TrackerErrorCallback = (error: unknown) => void;

type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

function createLandmarkerWith(
  fileset: VisionFileset,
  delegate: 'GPU' | 'CPU',
): Promise<FaceLandmarker> {
  return FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: FACE_LANDMARKER_MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFacialTransformationMatrixes: true,
    outputFaceBlendshapes: true,
  });
}

/** GPU で作れない端末（WebGL の制限・ドライバ）では CPU で作り直す。遅くなるが遊べなくなるよりよい */
async function createLandmarker(fileset: VisionFileset): Promise<FaceLandmarker> {
  try {
    return await createLandmarkerWith(fileset, 'GPU');
  } catch (gpuError) {
    console.warn('Face Landmarker を GPU で作れなかったので CPU で作り直します', gpuError);
    return createLandmarkerWith(fileset, 'CPU');
  }
}

export class FaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private frameCallbackHandle: number | null = null;
  private isRunning = false;
  private lastVideoTimeMs = -1;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onResult: TrackerCallback,
    // 省略可：debug 用の呼び出し側（debugUnwrap.ts）が 2 引数のままでも壊さないため。
    // 省略時も無音停止は避けたいので console.error に出す
    private readonly onError: TrackerErrorCallback = (error) =>
      console.error('FaceTracker が停止しました', error),
  ) {}

  /** モデル読み込みに失敗した場合は reject する（呼び出し側で画面に出す） */
  async start(): Promise<void> {
    if (this.isRunning) return;
    const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
    const landmarker = await createLandmarker(fileset);
    // await 中に stop() が呼ばれていたら、作ったものを捨てて終わる
    if (this.isStopRequested) {
      landmarker.close();
      return;
    }
    this.landmarker = landmarker;
    this.isRunning = true;
    this.scheduleNextFrame();
  }

  stop(): void {
    this.isStopRequested = true;
    this.isRunning = false;
    if (this.frameCallbackHandle !== null) {
      this.video.cancelVideoFrameCallback(this.frameCallbackHandle);
      this.frameCallbackHandle = null;
    }
    this.landmarker?.close();
    this.landmarker = null;
  }

  private isStopRequested = false;

  private scheduleNextFrame(): void {
    this.frameCallbackHandle = this.video.requestVideoFrameCallback((now) => {
      this.frameCallbackHandle = null;
      // 例外を握りつぶすと次フレームが予約されず、追跡が無音で止まるため、停止して通知する
      try {
        this.processFrame(now);
      } catch (error) {
        this.stop();
        this.onError(error);
        return;
      }
      if (this.isRunning) this.scheduleNextFrame();
    });
  }

  private processFrame(nowMs: number): void {
    if (this.landmarker === null) return;
    // detectForVideo のタイムスタンプは単調増加が必須。同じ値が来たフレームは飛ばす
    if (nowMs <= this.lastVideoTimeMs) return;
    this.lastVideoTimeMs = nowMs;

    const result = this.landmarker.detectForVideo(this.video, nowMs);
    const landmarks = result.faceLandmarks[0];
    const matrix = result.facialTransformationMatrixes[0];
    if (landmarks === undefined || matrix === undefined) {
      this.onResult({ kind: 'lost' }, this.video);
      return;
    }
    const expression = extractExpression(result.faceBlendshapes[0]?.categories);
    this.onResult({ kind: 'face', landmarks, matrix: matrix.data, expression }, this.video);
  }
}
