import type { Group } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createPlaceholderAvatar, type PlaceholderAvatarOptions } from './avatar';
import { findRequiredNodes } from './nodes';

export const AVATAR_MODEL_URL = '/models/avatar.glb';

const GLB_MAGIC = 'glTF';
const HTTP_NOT_FOUND = 404;

/** GLTFLoader.parseAsync の結果のうち使う部分。テストで差し替えやすいよう最小限にしてある */
export interface ParsedAvatarModel {
  scene: Group;
}

export type AvatarParser = (bytes: ArrayBuffer) => Promise<ParsedAvatarModel>;
export type AvatarFetch = (url: string) => Promise<Response>;
export type AvatarFactory = (options: PlaceholderAvatarOptions) => Group;

/** SPA フォールバックは無いファイルにも index.html を 200 で返すので、先頭 4 バイトで glb か判定する */
export function isGlb(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < GLB_MAGIC.length) return false;
  const head = new Uint8Array(bytes, 0, GLB_MAGIC.length);
  return String.fromCharCode(...head) === GLB_MAGIC;
}

/**
 * glb を 1 回だけ読む。無ければ null（仮モデルを使う）。
 * あるのに壊れている・必須ノードが無いときは、差し替えの失敗に気づけるよう例外で止める。
 */
export async function loadAvatarTemplate(
  fetchFn: AvatarFetch,
  parse: AvatarParser,
): Promise<Group | null> {
  const response = await fetchFn(AVATAR_MODEL_URL);
  if (response.status === HTTP_NOT_FOUND) {
    console.info(`${AVATAR_MODEL_URL} が無いので仮モデルを使います`);
    return null;
  }
  if (!response.ok) {
    throw new Error(`${AVATAR_MODEL_URL} の取得に失敗した（HTTP ${response.status}）`);
  }
  const bytes = await response.arrayBuffer();
  if (!isGlb(bytes)) {
    console.info(`${AVATAR_MODEL_URL} が glb ではない（ファイルが無い）ので仮モデルを使います`);
    return null;
  }

  let parsed: ParsedAvatarModel;
  try {
    parsed = await parse(bytes);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`${AVATAR_MODEL_URL} を glb として読めない: ${reason}`, { cause });
  }
  try {
    findRequiredNodes(parsed.scene);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`${AVATAR_MODEL_URL} の必須ノードが足りない: ${reason}`, { cause });
  }
  return parsed.scene;
}

/** template があれば複製（骨も別物になる）、無ければ仮モデル。胴体の色分けは仮モデルだけ */
export function createAvatarFactory(template: Group | null): AvatarFactory {
  if (template === null) return (options) => createPlaceholderAvatar(options);
  return () => clone(template) as Group;
}
