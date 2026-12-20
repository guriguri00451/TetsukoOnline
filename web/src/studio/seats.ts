import { Group, type Object3D } from 'three';
import type { AvatarFactory } from './avatarModel';
import { createPlaceholderAvatar, GUEST_TORSO_COLOR, HOST_TORSO_COLOR } from './avatar';

/** TECH 8.1：スタジオ側の「アバターを置く位置」の空ノード名 */
export const SEAT_NODE_NAMES = ['SeatHost', 'SeatGuest'] as const;

export interface SeatNodes {
  host: Object3D;
  guest: Object3D;
}

export interface SeatPlacement {
  /** 座面の中心（m）。アバターの原点（座面）がここに来る */
  position: readonly [x: number, y: number, z: number];
  /** Y 軸まわりの角度。+Z（正面）から回した向き。顔がこの向きを向く */
  yawRad: number;
}

/**
 * 部屋モデル（RoomV1）の家具位置。座標は glb の値を実測したもの（座面の上面 y=0.53）。
 * 部屋を作り直したらここを更新する。部屋が無いときも同じ位置に置く（カメラ割りがこの位置前提のため）。
 *
 * 向きは家具の向きそのものではなく、カメラ側へ振ってある。顔は平面に映像を貼ったものなので、
 * 家具どおり（アームチェアは -78°）に横を向くと顔が潰れて見える
 */
export const SEAT_LAYOUT = {
  /** 徹子用アームチェア（右）。向かいのソファ側へ振る。ゲストとの間隔は 2.6m（build_set.py の *_SIDE_SHIFT_X） */
  host: { position: [1.63, 0.53, -0.54], yawRad: -0.9 },
  /** ゲスト用ソファ（左）の右クッション。司会側へ少しだけ振る */
  guest: { position: [-0.97, 0.53, -0.71], yawRad: 0.5 },
} as const satisfies Record<'host' | 'guest', SeatPlacement>;

/**
 * 徹子（司会）モデルの拡大率。原点が座面なので、座面を基準に上へ・横へ大きくなる。
 * 顔メッシュ（FaceAnchor）も子なので一緒に拡大され、映像の顔とずれない
 */
export const HOST_AVATAR_SCALE = 1.3;

/** ゲストの拡大率。司会と同じく座面基準で拡大する */
export const GUEST_AVATAR_SCALE = 1.3;

function createSeat(name: (typeof SEAT_NODE_NAMES)[number], placement: SeatPlacement): Group {
  const seat = new Group();
  seat.name = name;
  seat.position.set(...placement.position);
  seat.rotation.y = placement.yawRad;
  return seat;
}

/** 不足は往復を避けるため、findRequiredNodes と同じくまとめてエラーにする */
export function findSeatNodes(root: Object3D): SeatNodes {
  const [host, guest] = SEAT_NODE_NAMES.map((name) => root.getObjectByName(name));
  const found = { SeatHost: host, SeatGuest: guest };
  const missing = SEAT_NODE_NAMES.filter((name) => found[name] === undefined);
  if (!host || !guest || missing.length > 0) {
    throw new Error(`席のノードが見つからない: ${missing.join(', ')}`);
  }
  return { host, guest };
}

/** 空ノードの席 2 つ。司会が画面右（アームチェア）、ゲストが左（ソファ） */
export function createSeats(): Group {
  const seats = new Group();
  seats.name = 'Seats';
  seats.add(createSeat('SeatHost', SEAT_LAYOUT.host), createSeat('SeatGuest', SEAT_LAYOUT.guest));
  return seats;
}

export interface SeatedAvatars {
  host: Group;
  guest: Group;
}

export interface SeatAvatarFactories {
  /** 司会席。省略時は仮アバター */
  createHostAvatar?: AvatarFactory;
  /** ゲスト席。省略時は仮アバター */
  createGuestAvatar?: AvatarFactory;
}

/** 各席に色違いのアバターを座らせる（席ごとに別の factory）。席ノードは findSeatNodes で名前から探す */
export function seatAvatars(
  root: Object3D,
  {
    createHostAvatar = createPlaceholderAvatar,
    createGuestAvatar = createPlaceholderAvatar,
  }: SeatAvatarFactories = {},
): SeatedAvatars {
  const seats = findSeatNodes(root);
  const host = createHostAvatar({ torsoColor: HOST_TORSO_COLOR });
  host.name = 'HostAvatar';
  host.scale.multiplyScalar(HOST_AVATAR_SCALE);
  const guest = createGuestAvatar({ torsoColor: GUEST_TORSO_COLOR });
  guest.name = 'GuestAvatar';
  guest.scale.multiplyScalar(GUEST_AVATAR_SCALE);
  seats.host.add(host);
  seats.guest.add(guest);
  return { host, guest };
}
