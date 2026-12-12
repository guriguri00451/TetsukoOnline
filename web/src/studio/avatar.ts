import { Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';

/** 顔メッシュ（cm 単位）を m に合わせる倍率。理由は faceMesh.ts を参照 */
export const FACE_ANCHOR_SCALE = 0.01;

const TORSO_SIZE = { width: 0.42, height: 0.55, depth: 0.22 };
const NECK_HEIGHT = TORSO_SIZE.height;
const HEAD_OFFSET_Y = 0.06;
const HEAD_RADIUS = 0.1;
// canonical face の原点は顔の中心付近（x,y ≈ 0）。球の中心より前・やや下に置いて顔が球の前面に乗るようにする
const HEAD_CENTER = { y: 0.08, z: -0.045 };
const FACE_ANCHOR_POSITION = { y: 0.07, z: 0.0 };

/**
 * 仮アバター（箱の胴体 + 球の頭）。原点は座面（座った腰の位置）。
 * 階層：root > Torso > Neck > Head > FaceAnchor（TECH 8.1 のノード名）。
 */
export function createPlaceholderAvatar(): Group {
  const root = new Group();
  root.name = 'PlaceholderAvatar';
  const material = new MeshStandardMaterial({ color: 0x8899aa });

  const torso = new Mesh(
    new BoxGeometry(TORSO_SIZE.width, TORSO_SIZE.height, TORSO_SIZE.depth),
    material,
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

  const skull = new Mesh(new SphereGeometry(HEAD_RADIUS, 24, 16), material);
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
