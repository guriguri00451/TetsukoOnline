import type { Group } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createPlaceholderAvatar, type PlaceholderAvatarOptions } from './avatar';
import { isGlb, loadOptionalGlb, validateLoadedGlb, type GlbFetch } from './glbLoader';
import { findRequiredNodes } from './nodes';

export { isGlb };

export const AVATAR_MODEL_URL = '/models/avatar.glb';

/** GLTFLoader.parseAsync の結果のうち使う部分。テストで差し替えやすいよう最小限にしてある */
export interface ParsedAvatarModel {
  scene: Group;
}

export type AvatarParser = (bytes: ArrayBuffer) => Promise<ParsedAvatarModel>;
export type AvatarFetch = GlbFetch;
export type AvatarFactory = (options: PlaceholderAvatarOptions) => Group;

/**
 * glb を 1 回だけ読む。無ければ null（仮モデルを使う）。
 * あるのに壊れている・必須ノードが無いときは、差し替えの失敗に気づけるよう例外で止める。
 */
export async function loadAvatarTemplate(
  fetchFn: AvatarFetch,
  parse: AvatarParser,
): Promise<Group | null> {
  const scene = await loadOptionalGlb(AVATAR_MODEL_URL, fetchFn, parse, '仮モデルを使います');
  if (scene === null) return null;
  validateLoadedGlb(AVATAR_MODEL_URL, 'の必須ノードが足りない', () => findRequiredNodes(scene));
  return scene;
}

/** template があれば複製（骨も別物になる）、無ければ仮モデル。胴体の色分けは仮モデルだけ */
export function createAvatarFactory(template: Group | null): AvatarFactory {
  if (template === null) return (options) => createPlaceholderAvatar(options);
  return () => clone(template) as Group;
}
