import {
  AmbientLight,
  Color,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';

const CAMERA_FOV_DEG = 30;
const MAX_PIXEL_RATIO = 2;

export interface StudioScene {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  resize(width: number, height: number): void;
  render(): void;
  dispose(): void;
}

/** 簡易スタジオ。本番のカメラワーク（CamWide など）は M3 で作る */
export function createStudioScene(canvas: HTMLCanvasElement): StudioScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));

  const scene = new Scene();
  scene.background = new Color(0x202733);

  const camera = new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 50);
  camera.position.set(0, 0.95, 1.6);
  camera.lookAt(0, 0.7, 0);

  scene.add(new AmbientLight(0xffffff, 1.2));
  const key = new DirectionalLight(0xffffff, 2);
  key.position.set(1, 2, 2);
  scene.add(key);

  const resize = (width: number, height: number): void => {
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
  };

  return {
    renderer,
    scene,
    camera,
    resize,
    render: () => renderer.render(scene, camera),
    dispose: () => renderer.dispose(),
  };
}
