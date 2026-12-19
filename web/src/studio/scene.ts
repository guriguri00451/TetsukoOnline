import {
  AmbientLight,
  Color,
  DirectionalLight,
  type Group,
  type Object3D,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { AvatarFactory } from './avatarModel';
import { sampleCameraPath, validateCameraPath, type CameraKeyframe } from './cameraPath';
import { createCameraNodes, findCameraNodes, retargetGuestCamera, type CameraCut } from './cameras';
import { findRequiredNodes } from './nodes';
import { createSeats, seatAvatars, type SeatedAvatars } from './seats';
import { WIDE_SHOT } from './wide';

const CAMERA_FOV_DEG = 30;
const MAX_PIXEL_RATIO = 2;
// スマホは推論・録画と GPU を取り合うので描画解像度を抑える。実機で足りなければさらに下げる
const MAX_PIXEL_RATIO_TOUCH = 1.5;
/** 注視点の距離。向きだけが画角を決めるので値は任意（寄りカットの顔までの距離に合わせた） */
const GUEST_CAMERA_TARGET_DISTANCE_M = 1.6;
const STUDIO_BACKGROUND = 0x202733;
// トップのプレビューは楽屋の鏡に映った壁（tokens.css の --tetsuko-wall-deep）。暗いと鏡に見えない
const PREVIEW_BACKGROUND = 0xe4b285;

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
  /** キーフレームのカメラパスを設定する（固定カットより優先）。undefined で解除して元のカットに戻る */
  setCameraPath(keyframes: readonly CameraKeyframe[] | undefined): void;
  /** パス設定中のカメラを timeMs の位置に置く。時刻は呼び出し側が渡す（毎フレーム呼ぶ想定） */
  updateCameraPath(timeMs: number): void;
  /** seated: true のときだけ使える。CamGuest の今の位置と、そこから正面へ向けた注視点（OP のカメラパスの終点用） */
  getGuestCameraPose(): { position: [number, number, number]; target: [number, number, number] };
  /** seated: true のときだけ使える。ゲスト席の見た目（身長）を変えた後に呼び、CamGuest を新しい顔の位置へ置き直す */
  refreshGuestCamera(): void;
  resize(width: number, height: number): void;
  render(): void;
  dispose(): void;
}

function faceAnchorPosition(avatar: Group): Vector3 {
  return findRequiredNodes(avatar).faceAnchor.getWorldPosition(new Vector3());
}

/** 簡易スタジオ。本番のカメラワーク（CamWide など）は M3 で作る */
export function createStudioScene(
  canvas: HTMLCanvasElement,
  options: StudioSceneOptions = {},
): StudioScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, isTouchDevice ? MAX_PIXEL_RATIO_TOUCH : MAX_PIXEL_RATIO),
  );

  const scene = new Scene();
  scene.background = new Color(options.seated ? PREVIEW_BACKGROUND : STUDIO_BACKGROUND);

  const camera = new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 50);
  const aimCamera = (isWide: boolean): void => {
    if (isWide) {
      camera.position.set(...WIDE_SHOT.position);
      camera.lookAt(...WIDE_SHOT.target);
    } else {
      // トップのプレビュー。アバターが頭から腰まで収まる距離（fov 30° で縦約 1.8m が映る）
      camera.position.set(0, 0.8, 3.4);
      camera.lookAt(0, 0.65, 0);
    }
  };
  aimCamera(options.seated === true);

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
  let cameraNodes: ReturnType<typeof findCameraNodes> | undefined;
  let cameraRig: Group | undefined;
  let currentCut: CameraCut | undefined;
  if (seatedAvatars) {
    // 顔の高さはアバターのモデルで違うので、座らせた後の実際の FaceAnchor を狙う
    scene.updateMatrixWorld(true);
    const rig = createCameraNodes({
      host: faceAnchorPosition(seatedAvatars.host),
      guest: faceAnchorPosition(seatedAvatars.guest),
    });
    scene.add(rig);
    cameraRig = rig;
    cameraNodes = findCameraNodes(rig);
  }
  let cameraPath: readonly CameraKeyframe[] | undefined;
  const setCameraPath = (keyframes: readonly CameraKeyframe[] | undefined): void => {
    if (keyframes === undefined) {
      cameraPath = undefined;
      if (currentCut !== undefined) setCameraCut(currentCut);
      return;
    }
    validateCameraPath(keyframes);
    cameraPath = [...keyframes];
    // 時刻が来るまでは先頭のポーズで待機させる
    updateCameraPath(-Infinity);
  };
  const updateCameraPath = (timeMs: number): void => {
    if (cameraPath === undefined) throw new Error('カメラパスが設定されていません');
    const pose = sampleCameraPath(cameraPath, timeMs);
    camera.position.set(...pose.position);
    camera.lookAt(...pose.target);
  };
  const setCameraCut = (cut: CameraCut): void => {
    if (cameraNodes === undefined)
      throw new Error('seated: true で作ったスタジオでだけカットを切り替えられます');
    currentCut = cut;
    // パス中はカットを覚えるだけにして、解除時に復帰できるようにする
    if (cameraPath !== undefined) return;
    const node = cameraNodes[cut];
    node.updateWorldMatrix(true, false);
    node.getWorldPosition(camera.position);
    node.getWorldQuaternion(camera.quaternion);
  };
  const refreshGuestCamera = (): void => {
    if (cameraRig === undefined || seatedAvatars === undefined)
      throw new Error('seated: true で作ったスタジオでだけゲストカメラを更新できます');
    scene.updateMatrixWorld(true);
    retargetGuestCamera(cameraRig, faceAnchorPosition(seatedAvatars.guest));
    // 今ゲストのカットを映している最中なら、映像にもすぐ反映する
    if (currentCut === 'guest') setCameraCut('guest');
  };
  const getGuestCameraPose = (): {
    position: [number, number, number];
    target: [number, number, number];
  } => {
    if (cameraNodes === undefined)
      throw new Error('seated: true で作ったスタジオでだけゲストカメラの姿勢を取れる');
    cameraNodes.guest.updateWorldMatrix(true, false);
    const position = cameraNodes.guest.getWorldPosition(new Vector3());
    const forward = new Vector3(0, 0, -1).applyQuaternion(
      cameraNodes.guest.getWorldQuaternion(new Quaternion()),
    );
    // 寄りカメラは顔と同じ高さから水平に見るので、正面方向へ進めた点が同じ画角の注視点になる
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
    // プレビューのアバターは原点（座面の高さ）に置くので、床のある部屋の中だと腰から下が床に埋まる
    if (room) room.visible = isVisible;
    // 席を出す（待機・通話）ときは従来のスタジオの背景に戻す
    scene.background = new Color(isVisible ? STUDIO_BACKGROUND : PREVIEW_BACKGROUND);
    aimCamera(isVisible);
  };

  const resize = (width: number, height: number): void => {
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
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
    refreshGuestCamera,
    resize,
    render: () => renderer.render(scene, camera),
    dispose: () => renderer.dispose(),
  };
}
