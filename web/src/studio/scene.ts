import {
  AmbientLight,
  Color,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { createSeats, seatAvatars, type SeatedAvatars } from './seats';

const CAMERA_FOV_DEG = 30;
const MAX_PIXEL_RATIO = 2;

/** 2 人が収まる引きの固定カット。カメラワーク（CamWide など）は M3 */
export const WIDE_SHOT = { position: [0, 1.0, 2.8], target: [0, 0.7, 0] } as const;

export interface StudioSceneOptions {
  /** true なら 2 席とアバター 2 体を置き、カメラを引きの 1 カットにする。省略時は従来どおり空のスタジオ */
  seated?: boolean;
}

export interface StudioScene {
  /** seated: true のときだけ入る */
  seatedAvatars?: SeatedAvatars;
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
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
  if (options.seated) {
    camera.position.set(...WIDE_SHOT.position);
    camera.lookAt(...WIDE_SHOT.target);
  } else {
    camera.position.set(0, 0.95, 1.6);
    camera.lookAt(0, 0.7, 0);
  }

  scene.add(new AmbientLight(0xffffff, 1.2));
  const key = new DirectionalLight(0xffffff, 2);
  key.position.set(1, 2, 2);
  scene.add(key);

  let seatedAvatars: SeatedAvatars | undefined;
  if (options.seated) {
    const seats = createSeats();
    scene.add(seats);
    seatedAvatars = seatAvatars(seats);
  }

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
    resize,
    render: () => renderer.render(scene, camera),
    dispose: () => renderer.dispose(),
  };
}
