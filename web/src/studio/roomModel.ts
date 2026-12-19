import type { Group } from 'three';
import type { AvatarFetch } from './avatarModel';
import { loadOptionalGlb } from './glbLoader';

export const ROOM_MODEL_URL = '/models/room.glb';

export interface ParsedRoomModel {
  scene: Group;
}

export type RoomParser = (bytes: ArrayBuffer) => Promise<ParsedRoomModel>;

/**
 * 部屋の glb を読む。無ければ null（部屋なしの暗い背景で動く）。
 * あるのに壊れているときは、差し替えの失敗に気づけるよう例外で止める（avatar.glb と同じ方針）。
 */
export async function loadRoom(fetchFn: AvatarFetch, parse: RoomParser): Promise<Group | null> {
  return loadOptionalGlb(ROOM_MODEL_URL, fetchFn, parse, '部屋なしで動きます');
}
