import type { Object3D } from 'three';

/** TECH 8.1：モデルとコードの約束事。本番モデルもこの名前を持つ */
export const REQUIRED_NODE_NAMES = ['Neck', 'Head', 'FaceAnchor'] as const;

export interface StudioNodes {
  neck: Object3D;
  head: Object3D;
  faceAnchor: Object3D;
}

/**
 * 名前で Neck / Head / FaceAnchor を探す。
 * 不足は 1 つずつ報告させると差し替え作業が往復になるので、まとめてエラーにする。
 */
export function findRequiredNodes(root: Object3D): StudioNodes {
  const [neck, head, faceAnchor] = REQUIRED_NODE_NAMES.map((name) => root.getObjectByName(name));
  const found = { Neck: neck, Head: head, FaceAnchor: faceAnchor };
  const missing = REQUIRED_NODE_NAMES.filter((name) => found[name] === undefined);
  if (!neck || !head || !faceAnchor || missing.length > 0) {
    throw new Error(`必須ノードが見つからない: ${missing.join(', ')}`);
  }
  return { neck, head, faceAnchor };
}
