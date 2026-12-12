import type { Object3D, Quaternion, Vector3 } from 'three';
import type { StudioNodes } from './nodes';

export interface HeadPoseInput {
  neck: Quaternion;
  head: Quaternion;
  /** m 単位・クランプ済み（クランプは呼び出し側の責務）。FaceAnchor の初期位置からのオフセット */
  translation: Vector3;
}

// 初期位置はモデルごとに違うので、最初に触れたときの位置を基準として覚える
const restPositions = new WeakMap<Object3D, Vector3>();

export function setHeadPose(nodes: StudioNodes, pose: HeadPoseInput): void {
  nodes.neck.quaternion.copy(pose.neck);
  nodes.head.quaternion.copy(pose.head);

  let rest = restPositions.get(nodes.faceAnchor);
  if (!rest) {
    rest = nodes.faceAnchor.position.clone();
    restPositions.set(nodes.faceAnchor, rest);
  }
  nodes.faceAnchor.position.copy(rest).add(pose.translation);
}
