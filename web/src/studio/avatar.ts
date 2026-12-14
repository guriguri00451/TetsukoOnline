import { Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';

/** 顔メッシュ（cm 単位）を m に合わせる倍率。理由は faceMesh.ts を参照 */
export const FACE_ANCHOR_SCALE = 0.01;

/** 衣装の代わり。2 人を見分けるため胴体の色だけ変える（TECH 8.1 の仮モデル） */
export const DEFAULT_TORSO_COLOR = 0x8899aa;
export const HOST_TORSO_COLOR = 0xc0504d;
export const GUEST_TORSO_COLOR = 0x4d80c0;

export interface PlaceholderAvatarOptions {
  torsoColor?: number;
}

const TORSO_SIZE = { width: 0.42, height: 0.55, depth: 0.22 };
const NECK_HEIGHT = TORSO_SIZE.height;
const HEAD_OFFSET_Y = 0.06;
/*
 * canonical face の頂点の境界ボックス（cm、canonicalFace.positions から計算）：
 *   x: -7.743 〜 7.743（中心 0.000）／ y: -9.403 〜 8.262（中心 -0.571）／ z: -2.436 〜 7.587（中心 2.575）
 *   鼻先（z 最大）= (0, -0.463, 7.587)。FACE_ANCHOR_SCALE=0.01 で m にすると高さ約 0.18 m・幅約 0.155 m。
 * 顔はカメラ映像が入るので、モデル側の頭は後頭部と髪だけ（TECH 6 章）。そのため Skull は顔の後ろに回し、
 * 顔の鼻・頬・額が球の表面より前に出るようにする（球の内側に入った顔は MeshBasicMaterial でも深度で隠れる）。
 */
const HEAD_RADIUS = 0.1;
const HEAD_CENTER = { y: 0.08, z: -0.08 };
// 顔の縦の中心（y 中心 -0.571cm）が Skull の中心の高さに来るように持ち上げる
const FACE_CENTER_Y_METERS = -0.00571;
const FACE_ANCHOR_POSITION = { y: HEAD_CENTER.y - FACE_CENTER_Y_METERS, z: 0.0 };

/**
 * 仮アバター（箱の胴体 + 球の頭）。原点は座面（座った腰の位置）。
 * 階層：root > Torso > Neck > Head > FaceAnchor（TECH 8.1 のノード名）。
 */
export function createPlaceholderAvatar(options: PlaceholderAvatarOptions = {}): Group {
  const { torsoColor = DEFAULT_TORSO_COLOR } = options;
  const root = new Group();
  root.name = 'PlaceholderAvatar';
  const torsoMaterial = new MeshStandardMaterial({ color: torsoColor });
  // 頭は後頭部・髪の代わりなので、胴体の色（衣装）とは独立させる
  const skullMaterial = new MeshStandardMaterial({ color: DEFAULT_TORSO_COLOR });

  const torso = new Mesh(
    new BoxGeometry(TORSO_SIZE.width, TORSO_SIZE.height, TORSO_SIZE.depth),
    torsoMaterial,
  );
  torso.name = 'Torso';
  torso.position.y = TORSO_SIZE.height / 2;
  root.add(torso);

  // Neck は回転の支点なので胴体の子ではなく root 直下の Bone にし、胴体の見た目と独立させる
  const neck = new Bone();
  neck.name = 'Neck';
  neck.position.y = NECK_HEIGHT;
  root.add(neck);

  const head = new Bone();
  head.name = 'Head';
  head.position.y = HEAD_OFFSET_Y;
  neck.add(head);

  const skull = new Mesh(new SphereGeometry(HEAD_RADIUS, 24, 16), skullMaterial);
  skull.name = 'Skull';
  skull.position.set(0, HEAD_CENTER.y, HEAD_CENTER.z);
  head.add(skull);

  const faceAnchor = new Group();
  faceAnchor.name = 'FaceAnchor';
  faceAnchor.position.set(0, FACE_ANCHOR_POSITION.y, FACE_ANCHOR_POSITION.z);
  faceAnchor.scale.setScalar(FACE_ANCHOR_SCALE);
  head.add(faceAnchor);

  return root;
}
