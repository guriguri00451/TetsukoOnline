import {
  AmbientLight,
  Color,
  DirectionalLight,
  type Group,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { AvatarFactory } from './avatarModel';
import { createCameraNodes, findCameraNodes, type CameraCut } from './cameras';
import { findRequiredNodes } from './nodes';
import { createSeats, seatAvatars, type SeatedAvatars } from './seats';
import { WIDE_SHOT } from './wide';

const CAMERA_FOV_DEG = 30;
const MAX_PIXEL_RATIO = 2;

export { WIDE_SHOT };

export interface StudioSceneOptions {
  /** true なら 2 席とアバター 2 体を置き、カメラを引きの 1 カットにする。省略時は従来どおり空のスタジオ */
  seated?: boolean;
  /** 司会席のアバターの作り方。省略時は createAvatar、それも無ければ仮モデル */
  createHostAvatar?: AvatarFactory;
  /** ゲスト席のアバターの作り方。省略時は createAvatar、それも無ければ仮モデル */
  createGuestAvatar?: AvatarFactory;
  /** 両席共通の作り方（旧オプション。呼び出し側を createHostAvatar / createGuestAvatar へ移すまでの互換） */
  createAvatar?: AvatarFactory;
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));

  const scene = new Scene();
  scene.background = new Color(0x202733);

  const camera = new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 50);
  const aimCamera = (isWide: boolean): void => {
    if (isWide) {
      camera.position.set(...WIDE_SHOT.position);
      camera.lookAt(...WIDE_SHOT.target);
    } else {
      camera.position.set(0, 0.95, 1.6);
      camera.lookAt(0, 0.7, 0);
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
      createHostAvatar: options.createHostAvatar ?? options.createAvatar,
      createGuestAvatar: options.createGuestAvatar ?? options.createAvatar,
    });
  }
  let cameraNodes: ReturnType<typeof findCameraNodes> | undefined;
  if (seatedAvatars) {
    // 顔の高さはアバターのモデルで違うので、座らせた後の実際の FaceAnchor を狙う
    scene.updateMatrixWorld(true);
    const rig = createCameraNodes({
      host: faceAnchorPosition(seatedAvatars.host),
      guest: faceAnchorPosition(seatedAvatars.guest),
    });
    scene.add(rig);
    cameraNodes = findCameraNodes(rig);
  }
  const setCameraCut = (cut: CameraCut): void => {
    if (cameraNodes === undefined)
      throw new Error('seated: true で作ったスタジオでだけカットを切り替えられます');
    const node = cameraNodes[cut];
    node.updateWorldMatrix(true, false);
    node.getWorldPosition(camera.position);
    node.getWorldQuaternion(camera.quaternion);
  };
  const setSeatsVisible = (isVisible: boolean): void => {
    if (seats === undefined)
      throw new Error('seated: true で作ったスタジオでだけ席を切り替えられます');
    seats.visible = isVisible;
    // プレビューのアバターは原点（座面の高さ）に置くので、床のある部屋の中だと腰から下が床に埋まる
    if (room) room.visible = isVisible;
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
    resize,
    render: () => renderer.render(scene, camera),
    dispose: () => renderer.dispose(),
  };
}
