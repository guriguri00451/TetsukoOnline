import type { CameraCut } from '@tetsuko/shared';
import { Group, Matrix4, type Object3D, Vector3 } from 'three';
import { SEAT_LAYOUT, type SeatPlacement } from './seats';
import { WIDE_SHOT } from './wide';

/** TECH 8.1：スタジオ側のカメラワーク 3 カットの空ノード名 */
export const CAMERA_NODE_NAMES = ['CamWide', 'CamHost', 'CamGuest'] as const;

export type { CameraCut };

export interface CameraNodes {
  wide: Object3D;
  host: Object3D;
  guest: Object3D;
}

/**
 * 仮アバターの FaceAnchor の座面からの高さ（avatar.ts の寸法から決まる値）。
 * アバターの寸法を変えたらここも更新する。ずれは cameras のテストで検出される。
 */
const FACE_HEIGHT_ABOVE_SEAT = 0.69571;
/** 顔からカメラまでの距離（m）。fov 30° で頭全体と肩口が収まる寄り（avatar.glb の頭は仮モデルより大きい） */
const CLOSE_UP_DISTANCE = 1.6;

/** 顔の位置（ワールド）。席ごとに渡す */
export interface FacePositions {
  host: Vector3;
  guest: Vector3;
}

/** アバターを座らせる前（または仮モデル）の顔の位置の見込み */
function placeholderFacePosition(seat: SeatPlacement): Vector3 {
  const [x, y, z] = seat.position;
  return new Vector3(x, y + FACE_HEIGHT_ABOVE_SEAT, z);
}

/** 不足は往復を避けるため、findRequiredNodes と同じくまとめてエラーにする */
export function findCameraNodes(root: Object3D): CameraNodes {
  const [wide, host, guest] = CAMERA_NODE_NAMES.map((name) => root.getObjectByName(name));
  const found = { CamWide: wide, CamHost: host, CamGuest: guest };
  const missing = CAMERA_NODE_NAMES.filter((name) => found[name] === undefined);
  if (!wide || !host || !guest || missing.length > 0) {
    throw new Error(`カメラのノードが見つからない: ${missing.join(', ')}`);
  }
  return { wide, host, guest };
}

/**
 * eye から target を見る向きにノードを置く。
 * Object3D.lookAt は Camera 以外だと +z を target に向けてしまい、カメラ(-z 前方)にコピーすると逆向きになるので行列で直接作る。
 */
function placeLookingAt(node: Object3D, eye: Vector3, target: Vector3): void {
  node.position.copy(eye);
  node.quaternion.setFromRotationMatrix(new Matrix4().lookAt(eye, target, new Vector3(0, 1, 0)));
}

/** 席は SEAT_LAYOUT の向きを向くので、寄りカメラは顔の正面側に置く */
function closeUpEye(face: Vector3, seat: SeatPlacement): Vector3 {
  const yawRad = seat.yawRad;
  return new Vector3(
    face.x + Math.sin(yawRad) * CLOSE_UP_DISTANCE,
    face.y,
    face.z + Math.cos(yawRad) * CLOSE_UP_DISTANCE,
  );
}

/**
 * 身長変更などで顔の位置が動いたあと、CamGuest を新しい顔に向けて置き直す。
 * CamWide / CamHost は触らない。facePosition は FaceAnchor のワールド位置
 */
export function retargetGuestCamera(rig: Object3D, facePosition: Vector3): void {
  const { guest } = findCameraNodes(rig);
  placeLookingAt(guest, closeUpEye(facePosition, SEAT_LAYOUT.guest), facePosition);
}

/**
 * 空ノードのカメラ 3 つ。CamWide は引きの固定カット（WIDE_SHOT）と同じ位置・向き。
 * 寄りの 2 つは faces の顔を狙う。顔の高さはアバターのモデルで違うので、実際の FaceAnchor の位置を渡す。
 * 省略時は仮モデルの寸法から見込む
 */
export function createCameraNodes(
  faces: FacePositions = {
    host: placeholderFacePosition(SEAT_LAYOUT.host),
    guest: placeholderFacePosition(SEAT_LAYOUT.guest),
  },
): Group {
  const rig = new Group();
  rig.name = 'CameraRig';
  const wide = new Group();
  wide.name = 'CamWide';
  placeLookingAt(wide, new Vector3(...WIDE_SHOT.position), new Vector3(...WIDE_SHOT.target));
  const host = new Group();
  host.name = 'CamHost';
  placeLookingAt(host, closeUpEye(faces.host, SEAT_LAYOUT.host), faces.host);
  const guest = new Group();
  guest.name = 'CamGuest';
  placeLookingAt(guest, closeUpEye(faces.guest, SEAT_LAYOUT.guest), faces.guest);
  rig.add(wide, host, guest);
  return rig;
}
