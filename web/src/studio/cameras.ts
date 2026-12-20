import { Group, Matrix4, type Object3D, Vector3 } from 'three';
import { SEAT_LAYOUT, type SeatPlacement } from './seats';
import { PORTRAIT_WIDE_SHOT, WIDE_SHOT } from './wide';

/** TECH 8.1：スタジオ側のカメラワーク 3 カットの空ノード名 */
export const CAMERA_NODE_NAMES = ['CamWide', 'CamHost', 'CamGuest'] as const;
/** スマホ縦持ちの画面用。録画は 16:9 のまま CAMERA_NODE_NAMES のカットで撮るので、画面だけ別の構図にする */
export const PORTRAIT_CAMERA_NODE_NAMES = [
  'CamWidePortrait',
  'CamHostPortrait',
  'CamGuestPortrait',
] as const;
type CameraNodeNames = typeof CAMERA_NODE_NAMES | typeof PORTRAIT_CAMERA_NODE_NAMES;

export type CameraCut = 'wide' | 'host' | 'guest';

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
/** カットの構図。横（16:9）と縦で、寄りの距離・顔の置き場所・引きの位置が違う */
interface Framing {
  rigName: string;
  nodeNames: CameraNodeNames;
  /** 顔からカメラまでの距離（m） */
  closeUpDistance: number;
  /** 狙う点を顔からどれだけ下げるか（m）。下げると顔が画面の上寄りに来て、胸元まで入る */
  closeUpTargetDrop: number;
  wideShot: {
    position: readonly [number, number, number];
    target: readonly [number, number, number];
  };
}

/** fov 30° で頭全体と肩口が収まる寄り（avatar.glb の頭は仮モデルより大きい） */
const LANDSCAPE_FRAMING: Framing = {
  rigName: 'CameraRig',
  nodeNames: CAMERA_NODE_NAMES,
  closeUpDistance: 1.6,
  closeUpTargetDrop: 0,
  wideShot: WIDE_SHOT,
};

/**
 * 縦（9:16 前後）の画面用。縦長のカメラは横の画角を保つよう fov を広げる（scene.ts の fovForAspect）ので、
 * 縦に余る分は顔を上 1/3 に置いて胸から下を入れる。
 * 引きは 2 人（横に 2.6m 離れている）を横並びで収めると豆粒になるので、
 * 司会の背後・斜めから 2 人を奥行き方向に重ねて撮る（肩越しのツーショット）
 */
const PORTRAIT_FRAMING: Framing = {
  rigName: 'CameraRigPortrait',
  nodeNames: PORTRAIT_CAMERA_NODE_NAMES,
  closeUpDistance: 1.5,
  closeUpTargetDrop: 0.25,
  wideShot: PORTRAIT_WIDE_SHOT,
};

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
export function findCameraNodes(
  root: Object3D,
  names: CameraNodeNames = CAMERA_NODE_NAMES,
): CameraNodes {
  const [wide, host, guest] = names.map((name) => root.getObjectByName(name));
  const missing = names.filter((name) => root.getObjectByName(name) === undefined);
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
function closeUpEye(face: Vector3, seat: SeatPlacement, framing: Framing): Vector3 {
  const yawRad = seat.yawRad;
  return new Vector3(
    face.x + Math.sin(yawRad) * framing.closeUpDistance,
    face.y,
    face.z + Math.cos(yawRad) * framing.closeUpDistance,
  );
}

function placeCloseUp(node: Object3D, face: Vector3, seat: SeatPlacement, framing: Framing): void {
  const target = face.clone().setY(face.y - framing.closeUpTargetDrop);
  placeLookingAt(node, closeUpEye(face, seat, framing), target);
}

/**
 * 身長変更などで顔の位置が動いたあと、CamGuest を新しい顔に向けて置き直す。
 * CamWide / CamHost は触らない。facePosition は FaceAnchor のワールド位置
 */
export function retargetGuestCamera(rig: Object3D, facePosition: Vector3): void {
  for (const framing of [LANDSCAPE_FRAMING, PORTRAIT_FRAMING]) {
    const frameRig = rig.getObjectByName(framing.rigName);
    if (frameRig === undefined) continue;
    const { guest } = findCameraNodes(frameRig, framing.nodeNames);
    placeCloseUp(guest, facePosition, SEAT_LAYOUT.guest, framing);
  }
}

function createFramedRig(faces: FacePositions, framing: Framing): Group {
  const rig = new Group();
  rig.name = framing.rigName;
  const [wideName, hostName, guestName] = framing.nodeNames;
  const wide = new Group();
  wide.name = wideName;
  placeLookingAt(
    wide,
    new Vector3(...framing.wideShot.position),
    new Vector3(...framing.wideShot.target),
  );
  const host = new Group();
  host.name = hostName;
  placeCloseUp(host, faces.host, SEAT_LAYOUT.host, framing);
  const guest = new Group();
  guest.name = guestName;
  placeCloseUp(guest, faces.guest, SEAT_LAYOUT.guest, framing);
  rig.add(wide, host, guest);
  return rig;
}

/**
 * 空ノードのカメラ。CamWide は引きの固定カット（WIDE_SHOT）と同じ位置・向き。
 * 寄りの 2 つは faces の顔を狙う。顔の高さはアバターのモデルで違うので、実際の FaceAnchor の位置を渡す。
 * 省略時は仮モデルの寸法から見込む。
 * 返す Group（CameraRig）の中に、横（16:9）の 3 カットと、縦の画面用の 3 カット（CameraRigPortrait）を持つ
 */
export function createCameraNodes(
  faces: FacePositions = {
    host: placeholderFacePosition(SEAT_LAYOUT.host),
    guest: placeholderFacePosition(SEAT_LAYOUT.guest),
  },
): Group {
  const rig = createFramedRig(faces, LANDSCAPE_FRAMING);
  rig.add(createFramedRig(faces, PORTRAIT_FRAMING));
  return rig;
}

/** createCameraNodes の中の縦の画面用カット */
export function findPortraitCameraNodes(rig: Object3D): CameraNodes {
  return findCameraNodes(rig, PORTRAIT_CAMERA_NODE_NAMES);
}
