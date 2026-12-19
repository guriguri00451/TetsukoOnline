import {
  AmbientLight,
  Color,
  DirectionalLight,
  type Group,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import type { AvatarFactory } from './avatarModel';
import { createCameraNodes, findCameraNodes, type CameraCut } from './cameras';
import { createSeats, seatAvatars, type SeatedAvatars } from './seats';
import { WIDE_SHOT } from './wide';

const CAMERA_FOV_DEG = 30;
const MAX_PIXEL_RATIO = 2;

export { WIDE_SHOT };

export interface StudioSceneOptions {
  /** true なら 2 席とアバター 2 体を置き、カメラを引きの 1 カットにする。省略時は従来どおり空のスタジオ */
  seated?: boolean;
  /** 席のアバターの作り方。省略時は仮モデル（glb を読めたときは createAvatarFactory の結果を渡す） */
  createAvatar?: AvatarFactory;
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

  let seatedAvatars: SeatedAvatars | undefined;
  let seats: Group | undefined;
  if (options.seated) {
    seats = createSeats();
    scene.add(seats);
    seatedAvatars = seatAvatars(seats, options.createAvatar);
  }
  let cameraNodes: ReturnType<typeof findCameraNodes> | undefined;
  if (options.seated) {
    const rig = createCameraNodes();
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
