import type { Object3D } from 'three';
import { guestEntranceAt, SEATED_MS, type GuestEntranceState } from '../show/guestEntrance';
import { isOpeningCameraActive, OPENING_CAMERA_PATH } from '../show/openingCamera';
import type { CameraKeyframe } from '../studio/cameraPath';
import type { CameraCut } from '../show/cameraDirector';
import type { GuestAnimator } from '../studio/guestAnimator';
import { SEAT_LAYOUT } from '../studio/seats';

/** OP の外では常にこの姿勢（着席済み）。位置はゲスト席ノードのローカル原点＝今までの SEAT_LAYOUT.guest */
const SEATED_REST: GuestEntranceState = {
  position: SEAT_LAYOUT.guest.position,
  yawRad: SEAT_LAYOUT.guest.yawRad,
  clip: 'Seated',
  clipTimeSec: 0,
  phase: 'seated',
};

export interface GuestEntranceScene {
  setCameraCut: (cut: CameraCut) => void;
  setCameraPath: (keyframes: readonly CameraKeyframe[] | undefined) => void;
  updateCameraPath: (timeMs: number) => void;
  getGuestCameraPose: () => {
    position: [number, number, number];
    target: [number, number, number];
  };
  refreshGuestCamera: () => void;
}

export interface GuestEntranceStage {
  /**
   * 毎フレーム呼ぶ。elapsedMs は OP の経過時間、OP の外（ロビー・他のパート・番組外）は null。
   * null や OP 以外では常に着席状態で、カメラパスも解除する
   */
  update: (elapsedMs: number | null) => void;
  /** 着席姿勢でゲストカメラを置き直す（入場中に呼ばれても CamGuest が着席位置の顔を狙うように） */
  refreshGuestCamera: () => void;
}

/**
 * ゲストのアバター（SeatGuest の子）の位置・向き・アニメと OP のカメラパスをまとめて動かす。
 * 着席後は子の原点・回転 0 に戻すので、SEAT_LAYOUT.guest どおりの席になる。
 */
export function createGuestEntranceStage(options: {
  avatar: Object3D;
  animator: GuestAnimator;
  scene: GuestEntranceScene;
}): GuestEntranceStage {
  const { avatar, animator, scene } = options;
  const [seatX, seatY, seatZ] = SEAT_LAYOUT.guest.position;
  const seatCos = Math.cos(SEAT_LAYOUT.guest.yawRad);
  const seatSin = Math.sin(SEAT_LAYOUT.guest.yawRad);

  let isPathActive = false;
  let lastElapsedMs: number | null = null;

  const applyAvatar = (state: GuestEntranceState): void => {
    avatar.visible = state.phase !== 'offstage';
    const isRest = state.phase === 'seated' || state.phase === 'sitting';
    // 着席中はワールド座標の往復で 1e-16 の誤差を出さず、きっかり原点に置く
    const dx = state.position[0] - seatX;
    const dz = state.position[2] - seatZ;
    avatar.position.set(
      isRest ? 0 : dx * seatCos - dz * seatSin,
      state.position[1] - seatY,
      isRest ? 0 : dx * seatSin + dz * seatCos,
    );
    avatar.rotation.y = isRest ? 0 : state.yawRad - SEAT_LAYOUT.guest.yawRad;
    // 仮パーツの animator は position.y を書くので、位置を決めたあとに呼ぶ
    if (state.clip !== null) animator.setTime(state.clip, state.clipTimeSec);
  };

  /** 終点は実際の CamGuest（身長に合わせて置き直した後）。固定カットへ戻るときに画が飛ばない */
  const buildPath = (): readonly CameraKeyframe[] => {
    const last = OPENING_CAMERA_PATH[OPENING_CAMERA_PATH.length - 1];
    if (last === undefined) throw new Error('OP のカメラパスが空です');
    const pose = scene.getGuestCameraPose();
    return [
      ...OPENING_CAMERA_PATH.slice(0, -1),
      { ...last, position: pose.position, target: pose.target },
    ];
  };

  const updateCamera = (elapsedMs: number | null): void => {
    const isActive = elapsedMs !== null && isOpeningCameraActive(elapsedMs);
    if (isActive) {
      if (!isPathActive) {
        scene.setCameraPath(buildPath());
        isPathActive = true;
      }
      scene.updateCameraPath(elapsedMs);
      return;
    }
    if (!isPathActive) return;
    // OP が着席完了まで進んだなら、パスの終点＝ゲストカットへ切り替えてから解除する。
    // 解除だけだと OP 前に覚えていたカット（wide など）へ飛ぶ。OP の途中で打ち切られたときは覚えているカットのまま
    if (elapsedMs !== null && elapsedMs >= SEATED_MS) scene.setCameraCut('guest');
    scene.setCameraPath(undefined);
    isPathActive = false;
  };

  return {
    update: (elapsedMs) => {
      lastElapsedMs = elapsedMs;
      applyAvatar(elapsedMs === null ? SEATED_REST : guestEntranceAt(elapsedMs));
      updateCamera(elapsedMs);
    },
    refreshGuestCamera: () => {
      applyAvatar(SEATED_REST);
      scene.refreshGuestCamera();
      applyAvatar(lastElapsedMs === null ? SEATED_REST : guestEntranceAt(lastElapsedMs));
      // 実際の CamGuest が変わったので、パスの終点を作り直す
      if (isPathActive) {
        scene.setCameraPath(buildPath());
        if (lastElapsedMs !== null) scene.updateCameraPath(lastElapsedMs);
      }
    },
  };
}
