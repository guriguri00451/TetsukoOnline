import {
  AmbientLight,
  type Camera,
  Color,
  DirectionalLight,
  type Group,
  MathUtils,
  type Object3D,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { AvatarFactory } from './avatarModel';
import {
  sampleCameraPath,
  validateCameraPath,
  type CameraKeyframe,
  type CameraPose,
} from './cameraPath';
import {
  createCameraNodes,
  findCameraNodes,
  findPortraitCameraNodes,
  retargetGuestCamera,
  type CameraCut,
  type CameraNodes,
} from './cameras';
import { findRequiredNodes } from './nodes';
import { createSeats, seatAvatars, type SeatedAvatars } from './seats';
import { WIDE_SHOT } from './wide';

const CAMERA_FOV_DEG = 30;
/**
 * 縦長の画面・小窓での横の画角。PerspectiveCamera の fov は縦の画角なので、縦長で 30° のままだと横が 14° 前後しか映らない。
 * 縦長のときは横の画角がこれになるよう fov を広げる
 */
const PORTRAIT_HORIZONTAL_FOV_DEG = 34;
const MAX_PIXEL_RATIO = 2;
// スマホは推論・録画と GPU を取り合うので描画解像度を抑える。実機で足りなければさらに下げる
const MAX_PIXEL_RATIO_TOUCH = 1.5;
/** 注視点の距離。向きだけが画角を決めるので値は任意（寄りカットの顔までの距離に合わせた） */
const GUEST_CAMERA_TARGET_DISTANCE_M = 1.6;
const STUDIO_BACKGROUND = 0x202733;
// トップのプレビューは楽屋の鏡に映った壁（tokens.css の --tetsuko-wall-deep）。暗いと鏡に見えない
const PREVIEW_BACKGROUND = 0xe4b285;
/**
 * 縦画面で録画用に描く 16:9 の領域（px）。録画の合成先（record/compositor.ts の RECORD_WIDTH × RECORD_HEIGHT）と同じにして、
 * 拡大・縮小を挟まない。スマホで重ければここを下げる（合成側が拡大する）
 */
const RECORD_REGION_WIDTH = 1280;
const RECORD_REGION_HEIGHT = 720;
const RECORD_ASPECT = RECORD_REGION_WIDTH / RECORD_REGION_HEIGHT;

export { WIDE_SHOT };

export interface StudioSceneOptions {
  /** true なら 2 席とアバター 2 体を置き、カメラを引きの 1 カットにする。省略時は従来どおり空のスタジオ */
  seated?: boolean;
  /** 司会席のアバターの作り方。省略時は仮モデル */
  createHostAvatar?: AvatarFactory;
  /** ゲスト席のアバターの作り方。省略時は仮モデル */
  createGuestAvatar?: AvatarFactory;
  /** 部屋のモデル（loadRoom の結果）。seated: true のときだけ置く。トップのプレビュー（席を隠す間）は隠れる */
  room?: Object3D | null;
  /**
   * 画面が縦長のとき縦構図に切り替えるか。省略時は true。
   * false なら画面の形にかかわらず横構図（PC で相手と同じ構図にするため）
   */
  allowPortrait?: boolean;
}

/** 描画バッファ上の矩形（px、左上原点。drawImage の切り抜きにそのまま使える） */
export interface FrameRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 録画に写す元。canvas の region の部分が、録画用カメラ（16:9 のカット）の絵 */
export interface RecordFrameSource {
  canvas: HTMLCanvasElement;
  region: FrameRegion;
}

/** 縦画面で自分の寄りを出す小窓。rect は画面上の位置（CSS px、ビューポート左上原点） */
export interface PictureInPicture {
  seat: 'host' | 'guest';
  rect: ScreenRect;
}

/** 画面上の矩形（CSS px、ビューポート左上原点） */
export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface RenderFrameOptions {
  /**
   * 録画中だけ渡す。WebGL の描画バッファは次のフレームで消えるので、この中で合成 canvas へ写すこと。
   * 縦画面では画面の絵とは別に 16:9 で描いてから呼ぶ
   */
  onRecordFrame?: (source: RecordFrameSource) => void;
  /** 縦画面のときだけ描く。メインのカットがその席の寄りなら同じ絵になるので描かない */
  pictureInPicture?: PictureInPicture | null;
  /**
   * 席を隠している間（トップのプレビュー）だけ使う。楽屋の鏡の内側。プレビューはこの矩形にだけ描く。
   * 狭い画面では鏡が画面の上に寄るので、画面全体に描くとアバターが鏡の外（壁の裏）に隠れる
   */
  previewRect?: ScreenRect | null;
}

export interface RenderFrameResult {
  /** 小窓を描いたか。描かなかったフレームは枠（DOM）も隠す */
  isPictureInPictureVisible: boolean;
}

export interface StudioScene {
  /** seated: true のときだけ入る */
  seatedAvatars?: SeatedAvatars;
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** seated: true のときだけ使える。false で席を隠してカメラを 1 体用に戻す（トップのプレビュー） */
  setSeatsVisible(isVisible: boolean): void;
  /** seated: true のときだけ使える。テレビのカットなので補間せず、ノードのワールド位置・向きへ即座に切り替える */
  setCameraCut(cut: CameraCut): void;
  /**
   * キーフレームのカメラパスを設定する（固定カットより優先）。undefined で解除して元のカットに戻る。
   * 画面（camera）と録画（recordCamera、常に横）の両方に当たる。portraitKeyframes は縦画面の画面表示だけが使う
   * （横用の画角のままだと縦の画面では画角外に出るため）。省略時は keyframes と同じ
   */
  setCameraPath(
    keyframes: readonly CameraKeyframe[] | undefined,
    portraitKeyframes?: readonly CameraKeyframe[],
  ): void;
  /** パス設定中のカメラを timeMs の位置に置く。時刻は呼び出し側が渡す（毎フレーム呼ぶ想定） */
  updateCameraPath(timeMs: number): void;
  /** seated: true のときだけ使える。CamGuest の今の位置と、そこから正面へ向けた注視点（OP のカメラパスの終点用） */
  getGuestCameraPose(): CameraPose;
  /** seated: true のときだけ使える。縦画面の引き・寄りの姿勢（縦用のカメラパスの両端用） */
  getPortraitCameraPoses(): { wide: CameraPose; guest: CameraPose };
  /** seated: true のときだけ使える。ゲスト席の見た目（身長）を変えた後に呼び、CamGuest を新しい顔の位置へ置き直す */
  refreshGuestCamera(): void;
  resize(width: number, height: number): void;
  /** 縦長（高さ > 幅）なら縦画面用のカットで描く */
  isPortrait(): boolean;
  render(): void;
  renderFrame(options?: RenderFrameOptions): RenderFrameResult;
  dispose(): void;
}

function faceAnchorPosition(avatar: Group): Vector3 {
  return findRequiredNodes(avatar).faceAnchor.getWorldPosition(new Vector3());
}

/** 横長なら従来の fov、縦長なら横の画角を PORTRAIT_HORIZONTAL_FOV_DEG に保つ fov */
export function fovForAspect(aspect: number): number {
  if (aspect >= 1) return CAMERA_FOV_DEG;
  const halfHorizontalRad = MathUtils.degToRad(PORTRAIT_HORIZONTAL_FOV_DEG / 2);
  return MathUtils.radToDeg(2 * Math.atan(Math.tan(halfHorizontalRad) / aspect));
}

function setAspect(target: PerspectiveCamera, aspect: number): void {
  target.aspect = aspect;
  target.fov = fovForAspect(aspect);
  target.updateProjectionMatrix();
}

function copyNodeToCamera(node: Object3D, target: Camera): void {
  node.updateWorldMatrix(true, false);
  node.getWorldPosition(target.position);
  node.getWorldQuaternion(target.quaternion);
}

/**
 * 簡易スタジオ。
 *
 * 縦画面（スマホ縦持ち）では、画面用の縦カットと録画用の 16:9 のカットを 1 つの WebGL コンテキストで描き分ける。
 * コンテキストを 2 つにすると顔の映像テクスチャを毎フレーム 2 回アップロードすることになるため。
 * 録画中は描画バッファを「画面の領域」と「録画の領域」が両方収まる大きさに広げ、左上に重ねて置く。
 * 先に録画の領域を描いて合成 canvas へ写し、その上から画面の領域を描く。
 * 画面に見せるのは左上の画面の領域だけで、canvas の CSS サイズを広げて右・下にはみ出た部分は body の overflow で隠す
 */
export function createStudioScene(
  canvas: HTMLCanvasElement,
  options: StudioSceneOptions = {},
): StudioScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const pixelRatio = Math.min(
    window.devicePixelRatio,
    isTouchDevice ? MAX_PIXEL_RATIO_TOUCH : MAX_PIXEL_RATIO,
  );
  // 描画バッファの大きさは px で自分で決める（縦画面で録画の領域ぶん広げるため）
  renderer.setPixelRatio(1);

  const scene = new Scene();
  scene.background = new Color(options.seated ? PREVIEW_BACKGROUND : STUDIO_BACKGROUND);

  const camera = new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 50);
  const recordCamera = new PerspectiveCamera(CAMERA_FOV_DEG, RECORD_ASPECT, 0.1, 50);
  const pipCamera = new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 50);
  camera.position.set(...WIDE_SHOT.position);
  camera.lookAt(...WIDE_SHOT.target);
  // トップのプレビュー（楽屋の鏡）。アバターが頭から腰まで収まる距離（fov 30° で縦約 1.8m が映る）
  const previewCamera = new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 50);
  previewCamera.position.set(0, 0.8, 3.4);
  previewCamera.lookAt(0, 0.65, 0);

  scene.add(new AmbientLight(0xffffff, 1.2));
  const key = new DirectionalLight(0xffffff, 2);
  key.position.set(1, 2, 2);
  scene.add(key);

  const room = options.seated ? (options.room ?? null) : null;
  if (room) scene.add(room);

  let seatedAvatars: SeatedAvatars | undefined;
  let seats: Group | undefined;
  if (options.seated) {
    seats = createSeats();
    scene.add(seats);
    seatedAvatars = seatAvatars(seats, {
      createHostAvatar: options.createHostAvatar,
      createGuestAvatar: options.createGuestAvatar,
    });
  }
  let cameraRig: Group | undefined;
  let landscapeNodes: CameraNodes | undefined;
  let portraitNodes: CameraNodes | undefined;
  if (seatedAvatars) {
    // 顔の高さはアバターのモデルで違うので、座らせた後の実際の FaceAnchor を狙う
    scene.updateMatrixWorld(true);
    const rig = createCameraNodes({
      host: faceAnchorPosition(seatedAvatars.host),
      guest: faceAnchorPosition(seatedAvatars.guest),
    });
    scene.add(rig);
    cameraRig = rig;
    landscapeNodes = findCameraNodes(rig);
    portraitNodes = findPortraitCameraNodes(rig);
  }

  let viewWidth = 1;
  let viewHeight = 1;
  const allowPortrait = options.allowPortrait ?? true;
  let isPortrait = false;
  let areSeatsVisible = options.seated === true;
  let currentCut: CameraCut = 'wide';
  /** 描画バッファの大きさ（px）。縦画面で録画中は画面より大きい */
  let bufferWidth = 1;
  let bufferHeight = 1;
  let hasRecordRegion = false;

  /** OP のカメラパス。設定中は固定カットより優先する。縦画面の画面表示だけ portrait 側を使う */
  let cameraPath:
    { landscape: readonly CameraKeyframe[]; portrait: readonly CameraKeyframe[] } | undefined;
  let cameraPathTimeMs = -Infinity;

  const applyCameraPath = (): void => {
    if (cameraPath === undefined) return;
    const pose = (keyframes: readonly CameraKeyframe[]) =>
      sampleCameraPath(keyframes, cameraPathTimeMs);
    const displayPose = pose(isPortrait ? cameraPath.portrait : cameraPath.landscape);
    camera.position.set(...displayPose.position);
    camera.lookAt(...displayPose.target);
    // 録画は常に横（16:9）。縦画面でも横用のパスをそのまま当てる
    const recordPose = pose(cameraPath.landscape);
    recordCamera.position.set(...recordPose.position);
    recordCamera.lookAt(...recordPose.target);
  };

  const applyCut = (): void => {
    if (cameraPath !== undefined) {
      // パス中は固定カットで上書きしない（カットは currentCut に覚えておき、解除時に復帰する）
      applyCameraPath();
      return;
    }
    if (landscapeNodes === undefined || portraitNodes === undefined || !areSeatsVisible) return;
    copyNodeToCamera((isPortrait ? portraitNodes : landscapeNodes)[currentCut], camera);
    copyNodeToCamera(landscapeNodes[currentCut], recordCamera);
  };
  applyCut();

  const setCameraPath = (
    keyframes: readonly CameraKeyframe[] | undefined,
    portraitKeyframes: readonly CameraKeyframe[] = keyframes ?? [],
  ): void => {
    if (keyframes === undefined) {
      cameraPath = undefined;
      applyCut();
      return;
    }
    validateCameraPath(keyframes);
    validateCameraPath(portraitKeyframes);
    cameraPath = { landscape: [...keyframes], portrait: [...portraitKeyframes] };
    // 時刻が来るまでは先頭のポーズで待機させる
    updateCameraPath(-Infinity);
  };
  const updateCameraPath = (timeMs: number): void => {
    if (cameraPath === undefined) throw new Error('カメラパスが設定されていません');
    cameraPathTimeMs = timeMs;
    applyCameraPath();
  };
  const setCameraCut = (cut: CameraCut): void => {
    if (landscapeNodes === undefined)
      throw new Error('seated: true で作ったスタジオでだけカットを切り替えられます');
    currentCut = cut;
    applyCut();
  };
  const refreshGuestCamera = (): void => {
    if (cameraRig === undefined || seatedAvatars === undefined)
      throw new Error('seated: true で作ったスタジオでだけゲストカメラを更新できます');
    scene.updateMatrixWorld(true);
    retargetGuestCamera(cameraRig, faceAnchorPosition(seatedAvatars.guest));
    // 今ゲストのカットを映している最中なら、映像にもすぐ反映する
    if (currentCut === 'guest') applyCut();
  };
  const getGuestCameraPose = (): CameraPose => {
    if (landscapeNodes === undefined)
      throw new Error('seated: true で作ったスタジオでだけゲストカメラの姿勢を取れる');
    return nodePose(landscapeNodes.guest);
  };
  const getPortraitCameraPoses = (): { wide: CameraPose; guest: CameraPose } => {
    if (portraitNodes === undefined)
      throw new Error('seated: true で作ったスタジオでだけ縦画面のカメラの姿勢を取れる');
    return { wide: nodePose(portraitNodes.wide), guest: nodePose(portraitNodes.guest) };
  };
  const nodePose = (node: Object3D): CameraPose => {
    node.updateWorldMatrix(true, false);
    const position = node.getWorldPosition(new Vector3());
    const forward = new Vector3(0, 0, -1).applyQuaternion(
      node.getWorldQuaternion(new Quaternion()),
    );
    // 寄りカメラは顔と同じ高さから水平に見る（縦の寄りは少し下を狙う）ので、正面方向へ進めた点が同じ画角の注視点になる
    const target = position.clone().addScaledVector(forward, GUEST_CAMERA_TARGET_DISTANCE_M);
    return {
      position: [position.x, position.y, position.z],
      target: [target.x, target.y, target.z],
    };
  };
  const setSeatsVisible = (isVisible: boolean): void => {
    if (seats === undefined)
      throw new Error('seated: true で作ったスタジオでだけ席を切り替えられます');
    seats.visible = isVisible;
    areSeatsVisible = isVisible;
    // プレビューのアバターは原点（座面の高さ）に置くので、床のある部屋の中だと腰から下が床に埋まる
    if (room) room.visible = isVisible;
    // 席を出す（待機・通話）ときは従来のスタジオの背景に戻す
    scene.background = new Color(isVisible ? STUDIO_BACKGROUND : PREVIEW_BACKGROUND);
    if (isVisible) setCameraCut('wide');
  };

  const applyLayout = (): void => {
    const displayWidth = Math.round(viewWidth * pixelRatio);
    const displayHeight = Math.round(viewHeight * pixelRatio);
    bufferWidth = hasRecordRegion ? Math.max(displayWidth, RECORD_REGION_WIDTH) : displayWidth;
    bufferHeight = hasRecordRegion ? Math.max(displayHeight, RECORD_REGION_HEIGHT) : displayHeight;
    renderer.setSize(bufferWidth, bufferHeight, false);
    // テストでは canvas が空オブジェクト
    if (canvas.style !== undefined) {
      canvas.style.width = hasRecordRegion ? `${bufferWidth / pixelRatio}px` : '';
      canvas.style.height = hasRecordRegion ? `${bufferHeight / pixelRatio}px` : '';
      // 鏡像（scaleX(-1)）は見えている画面の領域の中心で返す。canvas 全体の中心だと見える範囲がずれる
      canvas.style.transformOrigin = hasRecordRegion
        ? `${viewWidth / 2}px ${viewHeight / 2}px`
        : '';
    }
  };

  const resize = (width: number, height: number): void => {
    viewWidth = Math.max(width, 1);
    viewHeight = Math.max(height, 1);
    const wasPortrait = isPortrait;
    isPortrait = allowPortrait && viewHeight > viewWidth;
    // 録画の領域は縦画面でだけ要る。回転したら次のフレームを待たずに外す
    if (!isPortrait) hasRecordRegion = false;
    applyLayout();
    setAspect(camera, viewWidth / viewHeight);
    if (wasPortrait !== isPortrait) applyCut();
  };

  /** region は左上原点の px。WebGL の viewport は左下原点なので反転する */
  const renderRegion = (target: PerspectiveCamera, region: FrameRegion): void => {
    const glY = bufferHeight - region.y - region.height;
    renderer.setViewport(region.x, glY, region.width, region.height);
    renderer.setScissor(region.x, glY, region.width, region.height);
    renderer.setScissorTest(true);
    renderer.render(scene, target);
  };

  const toRegion = (rect: ScreenRect): FrameRegion => ({
    x: Math.round(rect.left * pixelRatio),
    y: Math.round(rect.top * pixelRatio),
    width: Math.round(rect.width * pixelRatio),
    height: Math.round(rect.height * pixelRatio),
  });

  const renderPreview = (rect: ScreenRect | null | undefined, display: FrameRegion): void => {
    const region = rect ? toRegion(rect) : display;
    if (region.width <= 0 || region.height <= 0) return;
    const aspect = region.width / region.height;
    previewCamera.aspect = aspect;
    // 鏡の中は「頭から腰まで」を縦に収める構図なので、縦長の鏡でも fov は広げない
    previewCamera.fov = rect ? CAMERA_FOV_DEG : fovForAspect(aspect);
    previewCamera.updateProjectionMatrix();
    if (rect) {
      // 鏡の外は壁（CSS）で隠れるが、番組の絵が残らないよう一度全体を消す
      renderer.setScissorTest(false);
      renderer.clear();
    }
    renderRegion(previewCamera, region);
  };

  const renderPictureInPicture = (pip: PictureInPicture): boolean => {
    if (portraitNodes === undefined || !areSeatsVisible || pip.seat === currentCut) return false;
    // 入場中のゲストは席にいない。寄りの小窓が空のソファを映さないよう、パスが終わるまで出さない
    if (cameraPath !== undefined && pip.seat === 'guest') return false;
    const region = toRegion(pip.rect);
    if (region.width <= 0 || region.height <= 0) return false;
    copyNodeToCamera(portraitNodes[pip.seat], pipCamera);
    setAspect(pipCamera, region.width / region.height);
    renderRegion(pipCamera, region);
    return true;
  };

  const renderFrame = ({
    onRecordFrame,
    pictureInPicture,
    previewRect,
  }: RenderFrameOptions = {}): RenderFrameResult => {
    const needsRecordRegion = isPortrait && onRecordFrame !== undefined && areSeatsVisible;
    if (needsRecordRegion !== hasRecordRegion) {
      hasRecordRegion = needsRecordRegion;
      applyLayout();
    }
    const display = {
      x: 0,
      y: 0,
      width: Math.round(viewWidth * pixelRatio),
      height: Math.round(viewHeight * pixelRatio),
    };
    if (!areSeatsVisible) {
      renderPreview(previewRect, display);
      return { isPictureInPictureVisible: false };
    }
    if (hasRecordRegion) {
      const region = { x: 0, y: 0, width: RECORD_REGION_WIDTH, height: RECORD_REGION_HEIGHT };
      renderRegion(recordCamera, region);
      onRecordFrame?.({ canvas, region });
    }
    renderRegion(camera, display);
    const isPictureInPictureVisible =
      isPortrait && pictureInPicture ? renderPictureInPicture(pictureInPicture) : false;
    // 横画面は画面の絵がそのまま録画の元（合成側で 16:9 に切り抜く）
    if (!hasRecordRegion) {
      onRecordFrame?.({ canvas, region: { x: 0, y: 0, width: bufferWidth, height: bufferHeight } });
    }
    return { isPictureInPictureVisible };
  };

  return {
    seatedAvatars,
    renderer,
    scene,
    camera,
    setSeatsVisible,
    setCameraCut,
    setCameraPath,
    updateCameraPath,
    getGuestCameraPose,
    getPortraitCameraPoses,
    refreshGuestCamera,
    resize,
    isPortrait: () => isPortrait,
    render: () => {
      renderFrame();
    },
    renderFrame,
    dispose: () => renderer.dispose(),
  };
}
