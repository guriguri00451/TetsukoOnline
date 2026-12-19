import { Group, type Object3D } from 'three';
import type { AvatarFactory } from './avatarModel';
import { createPlaceholderAvatar, GUEST_TORSO_COLOR, HOST_TORSO_COLOR } from './avatar';

/** TECH 8.1：スタジオ側の「アバターを置く位置」の空ノード名 */
export const SEAT_NODE_NAMES = ['SeatHost', 'SeatGuest'] as const;

export interface SeatNodes {
  host: Object3D;
  guest: Object3D;
}

/** 席の中心の x（m）。2 人の間隔は 2 倍 */
const SEAT_OFFSET_X = 0.5;
/** 向かい合うように内側へ振る角度。正面（カメラ向き）から少しだけ振る */
const SEAT_YAW_RAD = 0.3;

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

/** 空ノードの席 2 つ。司会が画面左、ゲストが右 */
export function createSeats(): Group {
  const seats = new Group();
  seats.name = 'Seats';
  const host = new Group();
  host.name = 'SeatHost';
  host.position.x = -SEAT_OFFSET_X;
  host.rotation.y = SEAT_YAW_RAD;
  const guest = new Group();
  guest.name = 'SeatGuest';
  guest.position.x = SEAT_OFFSET_X;
  guest.rotation.y = -SEAT_YAW_RAD;
  seats.add(host, guest);
  return seats;
}

export interface SeatedAvatars {
  host: Group;
  guest: Group;
}

/** 各席に色違いの仮アバターを座らせる。席ノードは findSeatNodes で名前から探す */
export function seatAvatars(
  root: Object3D,
  createAvatar: AvatarFactory = createPlaceholderAvatar,
): SeatedAvatars {
  const seats = findSeatNodes(root);
  const host = createAvatar({ torsoColor: HOST_TORSO_COLOR });
  host.name = 'HostAvatar';
  const guest = createAvatar({ torsoColor: GUEST_TORSO_COLOR });
  guest.name = 'GuestAvatar';
  seats.host.add(host);
  seats.guest.add(guest);
  return { host, guest };
}
