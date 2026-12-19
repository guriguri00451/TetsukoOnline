import type { CameraMove } from '@tetsuko/shared';
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Euler,
  type Group,
  Matrix4,
  type Object3D,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { AvatarFactory } from './avatarModel';
import { createCameraNodes, findCameraNodes, retargetGuestCamera, type CameraCut } from './cameras';
import { dollyInTravelM, handheldOffset, panBlend, resolveMove } from './cameraMoves';
import { findRequiredNodes } from './nodes';
import { createSeats, seatAvatars, type SeatedAvatars } from './seats';
import { WIDE_SHOT } from './wide';

const CAMERA_FOV_DEG = 30;
const UP_AXIS = new Vector3(0, 1, 0);
const MAX_PIXEL_RATIO = 2;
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
  /** move は cut に合うものだけ効く（合わなければ動きなし）。省略時は動きなし */
  setCameraCut(cut: CameraCut, move?: CameraMove): void;
  /** 毎フレーム呼ぶ。カメラの動き（ドリー・パン・手持ち揺れ）を dtMs 進める */
  update(dtMs: number): void;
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));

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
  // 動きの時計。moveElapsedMs はカット／動きが変わるたび 0 に戻り、handheldMs は流れ続ける
  let currentMove: CameraMove = 'none';
  let moveElapsedMs = 0;
  let handheldMs = 0;
  const scratch = {
    position: new Vector3(),
    forward: new Vector3(),
    quaternion: new Quaternion(),
    target: new Quaternion(),
    euler: new Euler(0, 0, 0, 'YXZ'),
    lookAtMatrix: new Matrix4(),
  };
  const applyCamera = (): void => {
    if (cameraNodes === undefined || currentCut === undefined) return;
    const node = cameraNodes[currentCut];
    node.updateWorldMatrix(true, false);
    node.getWorldPosition(scratch.position);
    node.getWorldQuaternion(scratch.quaternion);
    if (currentMove === 'dolly-in') {
      // カメラは顔を向いているので、前方へ進めば顔へ寄る
      scratch.forward.set(0, 0, -1).applyQuaternion(scratch.quaternion);
      scratch.position.addScaledVector(scratch.forward, dollyInTravelM(moveElapsedMs));
    } else if (currentMove === 'pan-host' || currentMove === 'pan-guest') {
      const who = currentMove === 'pan-host' ? 'host' : 'guest';
      if (seatedAvatars !== undefined) {
        scratch.lookAtMatrix.lookAt(
          scratch.position,
          faceAnchorPosition(seatedAvatars[who]),
          UP_AXIS,
        );
        scratch.target.setFromRotationMatrix(scratch.lookAtMatrix);
        scratch.quaternion.slerp(scratch.target, panBlend(moveElapsedMs));
      }
    }
    if (currentCut === 'wide') {
      // 待機中の手持ち揺れ。pan 中も重ねて、pan の開始で揺れが途切れないようにする
      const shake = handheldOffset(handheldMs);
      scratch.position.x += shake.x;
      scratch.position.y += shake.y;
      scratch.euler.set(shake.pitchRad, shake.yawRad, 0);
      scratch.target.setFromEuler(scratch.euler);
      scratch.quaternion.multiply(scratch.target);
    }
    camera.position.copy(scratch.position);
    camera.quaternion.copy(scratch.quaternion);
  };
  const setCameraCut = (cut: CameraCut, move: CameraMove = 'none'): void => {
    if (cameraNodes === undefined)
      throw new Error('seated: true で作ったスタジオでだけカットを切り替えられます');
    const resolvedMove = resolveMove(cut, move);
    // 同じカット・同じ動きの再通知で動きを巻き戻さない
    if (cut !== currentCut || resolvedMove !== currentMove) moveElapsedMs = 0;
    currentCut = cut;
    currentMove = resolvedMove;
    applyCamera();
  };
  const update = (dtMs: number): void => {
    moveElapsedMs += dtMs;
    handheldMs += dtMs;
    applyCamera();
  };
  const refreshGuestCamera = (): void => {
    if (cameraRig === undefined || seatedAvatars === undefined)
      throw new Error('seated: true で作ったスタジオでだけゲストカメラを更新できます');
    scene.updateMatrixWorld(true);
    retargetGuestCamera(cameraRig, faceAnchorPosition(seatedAvatars.guest));
    // 今ゲストのカットを映している最中なら、映像にもすぐ反映する
    if (currentCut === 'guest') applyCamera();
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
    update,
    refreshGuestCamera,
    resize,
    render: () => renderer.render(scene, camera),
    dispose: () => renderer.dispose(),
  };
}
