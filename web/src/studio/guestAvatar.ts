import {
  BUILD_SCALES,
  EAR_ACC_IDS,
  FACE_ACC_IDS,
  HAIR_COLORS,
  HAIR_IDS,
  HAND_ACC_IDS,
  HEAD_ACC_IDS,
  HEIGHT_SCALES,
  SKIN_COLORS,
  TOP_COLORS,
  TOP_IDS,
  type GuestLook,
} from '@tetsuko/shared';
import {
  type AnimationClip,
  BoxGeometry,
  Bone,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { FACE_ANCHOR_SCALE } from './avatar';
import type { AvatarFetch } from './avatarModel';
import {
  createFallbackAnimator,
  createRiggedAnimator,
  GUEST_CLIP_NAMES,
  type GuestAnimator,
} from './guestAnimator';
import { loadOptionalGlb, validateLoadedGlb } from './glbLoader';
import { findRequiredNodes } from './nodes';

export const GUEST_PARTS_URL = '/models/guest-parts.glb';

/** 色を差し替えるマテリアル名（PLAN「設計の要点」）。これ以外のマテリアルは固定色 */
const HAIR_MATERIAL = 'Hair';
const TOP_MATERIAL = 'TopMain';
const SKIN_MATERIAL = 'Skin';
const RECOLORED_MATERIAL_NAMES = [HAIR_MATERIAL, TOP_MATERIAL, SKIN_MATERIAL] as const;

const TORSO_NODE = 'Torso';
const ARMATURE_NODE = 'Armature';

/** GLTFLoader.parseAsync の結果のうち使う部分。animations は無い glb・テストでは省略できる */
export type GuestPartsParser = (
  bytes: ArrayBuffer,
) => Promise<{ scene: Group; animations?: AnimationClip[] }>;

export type GuestAvatarFactory = () => Group;
export type AnimatedGuestAvatarFactory = () => { avatar: Group; animator: GuestAnimator };

/** Neck・Head は既存の必須ノードとして別に検証される。ここは歩き・着席のために増える骨 */
const RIG_BONE_NAMES = [
  'Hips',
  'Spine',
  'Thigh_L',
  'Thigh_R',
  'Shin_L',
  'Shin_R',
  'Foot_L',
  'Foot_R',
  'UpperArm_L',
  'UpperArm_R',
  'Forearm_L',
  'Forearm_R',
];

const hairNode = (id: string): string => `Hair_${id}`;
const topNode = (id: string): string => `Top_${id}`;
const headAccNode = (id: string): string => `HeadAcc_${id}`;
const faceAccNode = (id: string): string => `FaceAcc_${id}`;
const earAccNode = (id: string): string => `EarAcc_${id}`;
const handAccNode = (id: string): string => `HandAcc_${id}`;

/** カタログの全 ID に対応するノード名。着せ替え時の「全部消す」対象でもある */
const HAIR_NODES = HAIR_IDS.map(hairNode);
const TOP_NODES = TOP_IDS.map(topNode);
const HEAD_ACC_NODES = HEAD_ACC_IDS.map(headAccNode);
const FACE_ACC_NODES = FACE_ACC_IDS.map(faceAccNode);
const EAR_ACC_NODES = EAR_ACC_IDS.map(earAccNode);
const HAND_ACC_NODES = HAND_ACC_IDS.map(handAccNode);
const CATALOG_NODE_NAMES = [
  ...HAIR_NODES,
  ...TOP_NODES,
  ...HEAD_ACC_NODES,
  ...FACE_ACC_NODES,
  ...EAR_ACC_NODES,
  ...HAND_ACC_NODES,
];

function collectMaterialNames(root: Object3D): Set<string> {
  const names = new Set<string>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const materials: Material[] = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) names.add(material.name);
  });
  return names;
}

/**
 * 不足は差し替えの往復を避けるため、名前をまとめて並べてエラーにする。
 * リグ（骨かクリップが 1 つでもある）なら骨 12 本とクリップ 3 つを全部要求する。
 * 1 つも無ければアニメ無しの glb として通し、呼び出し側が仮の簡易表現にフォールバックする。
 */
export function validateGuestParts(
  root: Object3D,
  clips: readonly AnimationClip[] = root.animations,
): void {
  const required = [TORSO_NODE, ...CATALOG_NODE_NAMES];
  const missingNodes = required.filter((name) => root.getObjectByName(name) === undefined);
  const missingRig = missingRigParts(root, clips);
  const materialNames = collectMaterialNames(root);
  const missingMaterials = RECOLORED_MATERIAL_NAMES.filter((name) => !materialNames.has(name));
  const missing = [
    ...missingNodes,
    ...missingMaterials.map((name) => `マテリアル ${name}`),
    ...missingRig,
  ];
  try {
    findRequiredNodes(root);
  } catch (cause) {
    missing.push(cause instanceof Error ? cause.message : String(cause));
  }
  if (missing.length > 0) throw new Error(`着せ替えパーツが足りない: ${missing.join(', ')}`);
}

function missingRigParts(root: Object3D, clips: readonly AnimationClip[]): string[] {
  const presentBones = RIG_BONE_NAMES.filter((name) => root.getObjectByName(name) !== undefined);
  if (presentBones.length === 0 && clips.length === 0) return [];
  const missingBones = RIG_BONE_NAMES.filter((name) => !presentBones.includes(name));
  const clipNames = new Set(clips.map((clip) => clip.name));
  const missingClips = GUEST_CLIP_NAMES.filter((name) => !clipNames.has(name));
  return [
    ...missingBones.map((name) => `ボーン ${name}`),
    ...missingClips.map((name) => `クリップ ${name}`),
  ];
}

/**
 * guest-parts.glb を 1 回だけ読む。無ければ null（仮パーツを使う）。
 * あるのに壊れている・約束のノードやマテリアルが無いときは、差し替えの失敗に気づけるよう例外で止める。
 */
export async function loadGuestPartsTemplate(
  fetchFn: AvatarFetch,
  parse: GuestPartsParser,
): Promise<Group | null> {
  // gltf.animations は scene の外にあるので、scene.animations に載せて 1 つの値として持ち回す
  let parsedClips: readonly AnimationClip[] = [];
  const scene = await loadOptionalGlb(
    GUEST_PARTS_URL,
    fetchFn,
    async (bytes) => {
      const parsed = await parse(bytes);
      parsedClips = parsed.animations ?? [];
      return parsed;
    },
    '仮パーツを使います',
  );
  if (scene === null) return null;
  scene.animations = [...parsedClips];
  validateLoadedGlb(GUEST_PARTS_URL, 'の約束を満たしていない', () => validateGuestParts(scene));
  return scene;
}

// --- 仮パーツ ---------------------------------------------------------------

const TORSO_SIZE = { width: 0.42, height: 0.55, depth: 0.22 };
const HEAD_RADIUS = 0.1;
const HEAD_CENTER = { y: 0.08, z: -0.08 };
const FACE_CENTER_Y_METERS = -0.00571;
const NEUTRAL_COLOR = 0x8899aa;
// canonical face の cm 座標系（FaceAnchor の子）で置く。目の高さ・左右はこの座標の目安
const GLASSES_EYE_OFFSET_CM = 3.2;
const GLASSES_EYE_Y_CM = 2.5;
const GLASSES_Z_CM = 6.5;

function namedMesh(
  name: string,
  geometry: BufferGeometry,
  material: Material,
  position: readonly [number, number, number],
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  return mesh;
}

function namedGroup(name: string, children: Object3D[] = []): Group {
  const group = new Group();
  group.name = name;
  // three の add() は引数 0 個だと console.error を出すので、空のときは呼ばない
  if (children.length > 0) group.add(...children);
  return group;
}

/**
 * glb が無いときの仮パーツ。ノード名・マテリアル名は本番と同じ。
 * 髪型ごとに形が違うことが分かれば十分なので、箱・球・円柱で粗く作る。
 * 原点は座面。階層は Torso > (Body, Top_*) と Neck > Head > (FaceAnchor, Hair_* ...)。
 */
export function createPlaceholderGuestParts(): Group {
  const hair = new MeshStandardMaterial({ name: HAIR_MATERIAL, color: NEUTRAL_COLOR });
  const top = new MeshStandardMaterial({ name: TOP_MATERIAL, color: NEUTRAL_COLOR });
  const skin = new MeshStandardMaterial({ name: SKIN_MATERIAL, color: NEUTRAL_COLOR });
  const fixed = new MeshStandardMaterial({ name: 'Accessory', color: 0x303030 });
  const r = HEAD_RADIUS;
  const cy = HEAD_CENTER.y;
  const cz = HEAD_CENTER.z;

  const root = new Group();
  root.name = 'GuestPlaceholder';

  const torso = namedGroup(TORSO_NODE);
  torso.position.y = TORSO_SIZE.height / 2;
  const topWidths = [0.42, 0.46, 0.44, 0.45, 0.43, 0.44, 0.5];
  torso.add(
    namedMesh('Body', new BoxGeometry(0.12, 0.56, 0.12), skin, [0, 0, 0]),
    ...TOP_IDS.map((id, index) =>
      namedMesh(
        topNode(id),
        new BoxGeometry(topWidths[index] as number, 0.55, 0.22 + index * 0.01),
        top,
        [0, 0, 0],
      ),
    ),
    // 膝の上で組んだ手の位置（Torso ローカル）。本番の glb も Torso の子
    ...HAND_ACC_IDS.map((id, index) =>
      namedMesh(
        handAccNode(id),
        new BoxGeometry(0.06, 0.06 + index * 0.02, 0.06),
        fixed,
        [0, -0.2, 0.14],
      ),
    ),
  );
  root.add(torso);

  const neck = new Bone();
  neck.name = 'Neck';
  neck.position.y = TORSO_SIZE.height;
  const head = new Bone();
  head.name = 'Head';
  head.position.y = 0.06;
  neck.add(head);
  root.add(neck);

  head.add(namedMesh('Skull', new SphereGeometry(r, 24, 16), skin, [0, cy, cz]));
  const faceAnchor = namedGroup('FaceAnchor');
  faceAnchor.position.set(0, cy - FACE_CENTER_Y_METERS, 0);
  faceAnchor.scale.setScalar(FACE_ANCHOR_SCALE);
  head.add(faceAnchor);

  // 髪型ごとに形を変える。hatLift は本番の glb と同じく userData に持たせる
  const hairMesh = (
    id: (typeof HAIR_IDS)[number],
    geometry: BufferGeometry,
    y: number,
    hatLift: number,
  ): Mesh => {
    const mesh = namedMesh(hairNode(id), geometry, hair, [0, cy + y, cz]);
    mesh.userData.hatLift = hatLift;
    return mesh;
  };
  const baldHair = namedGroup(hairNode('bald'));
  baldHair.userData.hatLift = 0;
  const hairShapes: Record<(typeof HAIR_IDS)[number], Object3D> = {
    short: hairMesh('short', new SphereGeometry(r * 1.05, 16, 8, 0, Math.PI * 2, 0, 1.6), 0, 0),
    afro: hairMesh('afro', new SphereGeometry(r * 1.8, 12, 8), 0.04, 0.08),
    regent: hairMesh('regent', new BoxGeometry(r * 1.6, r * 1.2, r * 2.6), 0.07, 0.03),
    chonmage: hairMesh('chonmage', new CylinderGeometry(0.015, 0.03, 0.16, 8), 0.14, 0.12),
    mohawk: hairMesh('mohawk', new BoxGeometry(0.03, r * 1.8, r * 2.2), 0.1, 0.07),
    moriage: hairMesh('moriage', new CylinderGeometry(r * 0.9, r * 1.4, r * 2.4, 12), 0.1, 0.1),
    bald: baldHair,
  };
  head.add(...HAIR_IDS.map((id) => hairShapes[id]));

  const headAccShape = (id: (typeof HEAD_ACC_IDS)[number], geometry: BufferGeometry): Mesh =>
    namedMesh(headAccNode(id), geometry, fixed, [0, cy + r, cz]);
  head.add(
    headAccShape('silkhat', new CylinderGeometry(r * 0.8, r * 0.8, 0.12, 12)),
    headAccShape('crown', new CylinderGeometry(r * 0.9, r * 0.7, 0.06, 8)),
    headAccShape('hardhat', new SphereGeometry(r * 1.1, 16, 8, 0, Math.PI * 2, 0, 1.3)),
    headAccShape('catears', new BoxGeometry(r * 1.8, 0.05, 0.03)),
    headAccShape('partyhat', new ConeGeometry(r * 0.6, 0.15, 12)),
    namedMesh(earAccNode('hoop'), new TorusGeometry(0.02, 0.004, 6, 12), fixed, [r, cy - 0.02, cz]),
    namedMesh(earAccNode('stud'), new SphereGeometry(0.008, 6, 6), fixed, [r, cy - 0.02, cz]),
  );

  const lens = (shape: 'round' | 'star'): Object3D[] =>
    [-1, 1].map((side) =>
      namedMesh(
        `${shape}_lens`,
        shape === 'round' ? new TorusGeometry(2, 0.25, 6, 16) : new CylinderGeometry(2, 2, 0.4, 5),
        fixed,
        [side * GLASSES_EYE_OFFSET_CM, GLASSES_EYE_Y_CM, GLASSES_Z_CM],
      ),
    );
  faceAnchor.add(
    namedGroup(faceAccNode('round_glasses'), lens('round')),
    namedGroup(faceAccNode('star_sunglasses'), lens('star')),
    namedGroup(faceAccNode('hana_megane'), [
      namedMesh('nose', new SphereGeometry(1.5, 8, 6), fixed, [0, 0, GLASSES_Z_CM + 1]),
    ]),
  );
  return root;
}

// --- 組み立て ---------------------------------------------------------------

/** SkeletonUtils.clone はマテリアルを共有する。色を変えると他の個体も変わるので、複製側で作り直す */
function cloneMaterials(root: Object3D): void {
  const cloned = new Map<Material, Material>();
  const cloneOnce = (material: Material): Material => {
    let copy = cloned.get(material);
    if (copy === undefined) {
      copy = material.clone();
      cloned.set(material, copy);
    }
    return copy;
  };
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.material = Array.isArray(node.material)
      ? node.material.map(cloneOnce)
      : cloneOnce(node.material);
  });
}

/** template が null なら仮パーツ。呼ぶたびに独立した（マテリアルも別の）アバターを返す */
export function createGuestAvatarFactory(template: Group | null): GuestAvatarFactory {
  const source = template ?? createPlaceholderGuestParts();
  return () => {
    const avatar = clone(source) as Group;
    cloneMaterials(avatar);
    return avatar;
  };
}

/**
 * 呼ぶたびに独立したアバターと、その姿勢を決める animator を返す。
 * リグとクリップのある glb ならミキサー、無ければ（仮パーツ含む）簡易表現。
 * 検証済み（validateGuestParts）の template を渡すこと。
 */
export function createAnimatedGuestAvatarFactory(
  template: Group | null,
): AnimatedGuestAvatarFactory {
  const createAvatar = createGuestAvatarFactory(template);
  const clips = template?.animations ?? [];
  return () => {
    const avatar = createAvatar();
    const animator =
      clips.length > 0 ? createRiggedAnimator(avatar, clips) : createFallbackAnimator(avatar);
    return { avatar, animator };
  };
}

function requireNode(avatar: Object3D, name: string): Object3D {
  const node = avatar.getObjectByName(name);
  if (node === undefined) throw new Error(`着せ替えノードが見つからない: ${name}`);
  return node;
}

function setColorByMaterialName(avatar: Object3D, materialName: string, hex: string): void {
  avatar.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const materials: Material[] = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (material.name === materialName && 'color' in material) {
        (material as MeshStandardMaterial).color.set(hex);
      }
    }
  });
}

function showOnly(avatar: Object3D, allNames: readonly string[], visibleName: string | null): void {
  for (const name of allNames) requireNode(avatar, name).visible = name === visibleName;
}

/** 帽子類の元の高さ（初回に記録）。差分で付けることで、何回呼んでも足し算にならない */
const BASE_Y_KEY = 'guestBaseY';

/** 表示中の髪の hatLift（無ければ 0）だけ、帽子類を元の位置から上へずらす */
function liftHeadAccessories(avatar: Object3D, visibleHairName: string): void {
  const rawLift: unknown = requireNode(avatar, visibleHairName).userData.hatLift;
  const hatLift = typeof rawLift === 'number' && Number.isFinite(rawLift) ? rawLift : 0;
  for (const name of HEAD_ACC_NODES) {
    const node = requireNode(avatar, name);
    node.userData[BASE_Y_KEY] ??= node.position.y;
    node.position.y = (node.userData[BASE_Y_KEY] as number) + hatLift;
  }
}

/**
 * 見た目を反映する。毎回「全部消してから選んだものだけ付ける」ので、何回呼んでも結果は look だけで決まる。
 * 仮パーツは Torso のスケールで表す（Neck に非一様スケールを掛けると Head を傾けたときにせん断するため）。
 * リグ付き glb（Armature あり）は Armature のスケール＋Neck の逆スケール（契約文書「A1 で確定したこと」）。
 */
export function applyGuestLook(avatar: Group, look: GuestLook): void {
  showOnly(avatar, HAIR_NODES, hairNode(look.hair));
  showOnly(avatar, TOP_NODES, topNode(look.top));
  showOnly(avatar, HEAD_ACC_NODES, look.headAcc === 'none' ? null : headAccNode(look.headAcc));
  showOnly(avatar, FACE_ACC_NODES, look.faceAcc === 'none' ? null : faceAccNode(look.faceAcc));
  showOnly(avatar, EAR_ACC_NODES, look.earAcc === 'none' ? null : earAccNode(look.earAcc));
  showOnly(avatar, HAND_ACC_NODES, look.handAcc === 'none' ? null : handAccNode(look.handAcc));
  liftHeadAccessories(avatar, hairNode(look.hair));

  setColorByMaterialName(
    avatar,
    HAIR_MATERIAL,
    (HAIR_COLORS[look.hairColor] as { hex: string }).hex,
  );
  setColorByMaterialName(avatar, TOP_MATERIAL, (TOP_COLORS[look.topColor] as { hex: string }).hex);
  setColorByMaterialName(avatar, SKIN_MATERIAL, (SKIN_COLORS[look.skin] as { hex: string }).hex);

  const heightScale = HEIGHT_SCALES[look.height] as number;
  const buildScale = BUILD_SCALES[look.build] as number;
  avatar.scale.set(1, 1, 1);
  const { neck, head } = findRequiredNodes(avatar);
  const armature = avatar.getObjectByName(ARMATURE_NODE);
  if (armature === undefined) {
    applyPlaceholderBody(avatar, buildScale, heightScale, neck);
  } else {
    applyRiggedBody(avatar, armature, buildScale, heightScale, neck);
  }
  // Head の Neck からのオフセットは、どちらの場合も従来どおり身長比で動かす
  head.userData[BASE_Y_KEY] ??= head.position.y;
  head.position.y = (head.userData[BASE_Y_KEY] as number) * heightScale;
}

/** 仮パーツ（リグ無し）：Torso のスケールで体型・身長を表す。Neck の位置は身長に比例させる */
function applyPlaceholderBody(
  avatar: Group,
  buildScale: number,
  heightScale: number,
  neck: Object3D,
): void {
  const torso = requireNode(avatar, TORSO_NODE);
  torso.scale.set(buildScale, heightScale, buildScale);
  // 手持ち小物は Torso の子なので、Y の伸縮を打ち消して縦に潰れ・伸びしないようにする（回転しないのでせん断は出ない）
  for (const id of HAND_ACC_IDS) {
    requireNode(avatar, handAccNode(id)).scale.set(1, 1 / heightScale, 1);
  }
  // Neck は Torso の兄弟（ルート直下）なので Torso のスケールは掛からない。初回の位置を保存して累積を防ぐ
  neck.scale.set(1, 1, 1);
  neck.userData[BASE_Y_KEY] ??= neck.position.y;
  neck.position.y = (neck.userData[BASE_Y_KEY] as number) * heightScale;
}

/**
 * リグ付き glb：スキンメッシュは Torso のスケールが効かないので Armature に掛ける（位置にも効くので
 * Neck の位置補正は不要）。頭が潰れないよう Neck に逆スケールを掛ける。HandAcc は前腕ボーンの子で補正不要。
 */
function applyRiggedBody(
  avatar: Group,
  armature: Object3D,
  buildScale: number,
  heightScale: number,
  neck: Object3D,
): void {
  armature.scale.set(buildScale, heightScale, buildScale);
  neck.scale.set(1 / buildScale, 1 / heightScale, 1 / buildScale);
  requireNode(avatar, TORSO_NODE).scale.set(1, 1, 1);
  for (const id of HAND_ACC_IDS) requireNode(avatar, handAccNode(id)).scale.set(1, 1, 1);
}
