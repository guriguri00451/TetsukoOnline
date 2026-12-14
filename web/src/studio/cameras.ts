import { Group, Matrix4, type Object3D, Vector3 } from 'three';
import { WIDE_SHOT } from './wide';

/** TECH 8.1：スタジオ側のカメラワーク 3 カットの空ノード名 */
export const CAMERA_NODE_NAMES = ['CamWide', 'CamHost', 'CamGuest'] as const;

export type CameraCut = 'wide' | 'host' | 'guest';

export interface CameraNodes {
  wide: Object3D;
  host: Object3D;
  guest: Object3D;
}

/**
 * 仮アバターの FaceAnchor のワールド位置（seats.ts の席配置と avatar.ts の寸法から決まる値）。
 * 席やアバターの寸法を変えたらここも更新する。ずれは cameras のテストで検出される。
 */
const HOST_FACE_POSITION = new Vector3(-0.5, 0.69571, 0);
const GUEST_FACE_POSITION = new Vector3(0.5, 0.69571, 0);
/** 顔からカメラまでの距離（m）。fov 30° で顔と肩口が収まる寄り */
const CLOSE_UP_DISTANCE = 1.0;
/** 席の向き（seats.ts の SEAT_YAW_RAD）。席は内側を向くので、寄りカメラは顔の正面側に置く */
const FACE_YAW_RAD = 0.3;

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

function closeUpEye(face: Vector3, yawRad: number): Vector3 {
  return new Vector3(
    face.x + Math.sin(yawRad) * CLOSE_UP_DISTANCE,
    face.y,
    face.z + Math.cos(yawRad) * CLOSE_UP_DISTANCE,
  );
}

/** 空ノードのカメラ 3 つ。CamWide は引きの固定カット（WIDE_SHOT）と同じ位置・向き */
export function createCameraNodes(): Group {
  const rig = new Group();
  rig.name = 'CameraRig';
  const wide = new Group();
  wide.name = 'CamWide';
  placeLookingAt(wide, new Vector3(...WIDE_SHOT.position), new Vector3(...WIDE_SHOT.target));
  const host = new Group();
  host.name = 'CamHost';
  placeLookingAt(host, closeUpEye(HOST_FACE_POSITION, FACE_YAW_RAD), HOST_FACE_POSITION);
  const guest = new Group();
  guest.name = 'CamGuest';
  placeLookingAt(guest, closeUpEye(GUEST_FACE_POSITION, -FACE_YAW_RAD), GUEST_FACE_POSITION);
  rig.add(wide, host, guest);
  return rig;
}
