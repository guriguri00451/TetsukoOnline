import type { Group } from 'three';
import { isGlb, type AvatarFetch } from './avatarModel';

export const ROOM_MODEL_URL = '/models/room.glb';

const HTTP_NOT_FOUND = 404;

export interface ParsedRoomModel {
  scene: Group;
}

export type RoomParser = (bytes: ArrayBuffer) => Promise<ParsedRoomModel>;

/**
 * 部屋の glb を読む。無ければ null（部屋なしの暗い背景で動く）。
 * あるのに壊れているときは、差し替えの失敗に気づけるよう例外で止める（avatar.glb と同じ方針）。
 */
export async function loadRoom(fetchFn: AvatarFetch, parse: RoomParser): Promise<Group | null> {
  const response = await fetchFn(ROOM_MODEL_URL);
  if (response.status === HTTP_NOT_FOUND) {
    console.info(`${ROOM_MODEL_URL} が無いので部屋なしで動きます`);
    return null;
  }
  if (!response.ok) {
    throw new Error(`${ROOM_MODEL_URL} の取得に失敗した（HTTP ${response.status}）`);
  }
  const bytes = await response.arrayBuffer();
  if (!isGlb(bytes)) {
    console.info(`${ROOM_MODEL_URL} が glb ではない（ファイルが無い）ので部屋なしで動きます`);
    return null;
  }
  try {
    return (await parse(bytes)).scene;
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`${ROOM_MODEL_URL} を glb として読めない: ${reason}`, { cause });
  }
}
