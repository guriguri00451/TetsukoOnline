/* global console, process */
// 一時出力した glb を three.js で読み、約束のボーン・既存ノード名・親子関係が揃っているか確かめる。
// 使い方: cd web && node assets/GuestV1/verify_rig.mjs /tmp/guest-rig.glb
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';

const EXPECTED_BONES = [
  'Hips',
  'Spine',
  'Neck',
  'Head',
  'Thigh_L',
  'Shin_L',
  'Foot_L',
  'Thigh_R',
  'Shin_R',
  'Foot_R',
  'UpperArm_L',
  'Forearm_L',
  'UpperArm_R',
  'Forearm_R',
];
const BONE_PARENTS = {
  Hips: 'Armature',
  Spine: 'Hips',
  Neck: 'Spine',
  Head: 'Neck',
  Thigh_L: 'Hips',
  Shin_L: 'Thigh_L',
  Foot_L: 'Shin_L',
  Thigh_R: 'Hips',
  Shin_R: 'Thigh_R',
  Foot_R: 'Shin_R',
  UpperArm_L: 'Spine',
  Forearm_L: 'UpperArm_L',
  UpperArm_R: 'Spine',
  Forearm_R: 'UpperArm_R',
};
const SKINNED = [
  'Body',
  'Bottom',
  'Top_tshirt',
  'Top_labcoat',
  'Top_happi',
  'Top_montsuki',
  'Top_jersey',
  'Top_tuxedo',
  'Top_spacesuit',
];
const HEAD_CHILDREN = {
  Hair: ['short', 'afro', 'regent', 'chonmage', 'mohawk', 'moriage', 'bald'],
  HeadAcc: ['silkhat', 'crown', 'hardhat', 'catears', 'partyhat'],
  EarAcc: ['hoop', 'stud'],
};
const FACE_ACC = ['round_glasses', 'hana_megane', 'star_sunglasses'];
const HAND_ACC = ['bouquet', 'sensu', 'mic', 'temiyage', 'bear'];

const problems = [];
const expectParent = (name, parentName, root) => {
  const node = root.getObjectByName(name);
  if (!node) return problems.push(`ノードが無い: ${name}`);
  if (node.parent?.name !== parentName)
    problems.push(`${name} の親が ${node.parent?.name}（期待: ${parentName}）`);
};

const buffer = readFileSync(process.argv[2]);
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
const gltf = await new GLTFLoader().parseAsync(arrayBuffer, '');
const root = gltf.scene;
root.updateMatrixWorld(true);

for (const bone of EXPECTED_BONES) {
  const node = root.getObjectByName(bone);
  if (!node) problems.push(`ボーンが無い: ${bone}`);
  else if (!node.isBone) problems.push(`${bone} がボーンでない`);
  else expectParent(bone, BONE_PARENTS[bone], root);
}
for (const name of SKINNED) {
  const mesh = root.getObjectByName(name);
  // 複数マテリアルのメッシュは、同名の Group の下にマテリアルごとの SkinnedMesh が並ぶ
  const isSkinned =
    mesh &&
    (mesh.isSkinnedMesh ||
      (mesh.children.length > 0 && mesh.children.every((child) => child.isSkinnedMesh)));
  if (!isSkinned) problems.push(`スキンメッシュでない: ${name}`);
  else expectParent(name, 'Torso', root);
}
expectParent('Torso', 'Guest', root);
expectParent('Armature', 'Guest', root);
expectParent('FaceAnchor', 'Head', root);
for (const [prefix, ids] of Object.entries(HEAD_CHILDREN)) {
  for (const id of ids) expectParent(`${prefix}_${id}`, 'Head', root);
}
for (const id of FACE_ACC) expectParent(`FaceAcc_${id}`, 'FaceAnchor', root);
for (const id of HAND_ACC) expectParent(`HandAcc_${id}`, 'Forearm_R', root);

// ボーンのレスト回転が単位であること（Head 子の position.y を「上」として使う前提）
for (const bone of EXPECTED_BONES) {
  const node = root.getObjectByName(bone);
  if (node && Math.abs(node.quaternion.w) < 1 - 1e-5)
    problems.push(
      `${bone} のレスト回転が単位でない: ${node.quaternion.toArray().map((v) => v.toFixed(3))}`,
    );
}
// hatLift が残っていること
const lift = root.getObjectByName('Hair_moriage')?.userData.hatLift;
if (lift !== 1.05) problems.push(`Hair_moriage の hatLift が ${lift}`);

// 体型の確認：Armature の X・Z スケールでスキンメッシュが太るか。Neck の逆スケールで頭が太らないか
const bounds = (object) =>
  new THREE.Box3().setFromObject(object, true).getSize(new THREE.Vector3());
const before = bounds(root.getObjectByName('Top_tshirt'));
const armature = root.getObjectByName('Armature');
armature.scale.set(1.12, 1, 1.12);
root.getObjectByName('Neck').scale.set(1 / 1.12, 1, 1 / 1.12);
root.updateMatrixWorld(true);
const after = bounds(root.getObjectByName('Top_tshirt'));
console.log(`Top_tshirt の幅 ${before.x.toFixed(3)} → ${after.x.toFixed(3)}（期待 ×1.12）`);
if (Math.abs(after.x / before.x - 1.12) > 0.02)
  problems.push('Armature のスケールがスキンメッシュに効いていない');
armature.scale.set(1, 1, 1);
root.getObjectByName('Neck').scale.set(1, 1, 1);
const torsoOnly = root.getObjectByName('Torso');
torsoOnly.scale.set(1.12, 1, 1.12);
root.updateMatrixWorld(true);
const torsoScaled = bounds(root.getObjectByName('Top_tshirt'));
console.log(
  `参考: Torso ノードに掛けた場合の幅 ${torsoScaled.x.toFixed(3)}（変わらなければスキンメッシュには効かない）`,
);

console.log(`ボーン ${EXPECTED_BONES.length} 個、スキンメッシュ ${SKINNED.length} 個を確認`);
if (problems.length) {
  console.error('NG:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('OK: 約束のボーンと既存ノード・親子関係が揃っている');
