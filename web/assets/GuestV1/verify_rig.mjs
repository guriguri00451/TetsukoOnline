/* global console, process */
// 一時出力した glb を three.js で読み、約束のボーン・既存ノード名・親子関係が揃っているか確かめる。
// 使い方: cd web && node assets/GuestV1/verify_rig.mjs /tmp/guest-rig.glb
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';

const ANIMATED_BONES = [
  'Hips',
  'Spine',
  'Neck',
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
const bounds = (object, part = 'size') => {
  const box = new THREE.Box3().setFromObject(object, true);
  return part === 'min' ? box.min : box.getSize(new THREE.Vector3());
};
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

// ---- クリップ ----
const EXPECTED_CLIPS = { Walk: 2.0, SitDown: 3.0, Seated: 4.0 };
for (const [clipName, durationSec] of Object.entries(EXPECTED_CLIPS)) {
  const clip = gltf.animations.find((candidate) => candidate.name === clipName);
  if (!clip) {
    problems.push(`クリップが無い: ${clipName}`);
    continue;
  }
  if (Math.abs(clip.duration - durationSec) > 0.05)
    problems.push(`${clipName} の長さが ${clip.duration}s（期待 ${durationSec}s）`);
  const scaleTracks = clip.tracks.filter((track) => track.name.endsWith('.scale'));
  if (scaleTracks.length > 0) problems.push(`${clipName} にスケールのトラックがある`);
  const animatedBones = new Set(clip.tracks.map((track) => track.name.split('.')[0]));
  for (const bone of ANIMATED_BONES)
    if (!animatedBones.has(bone)) problems.push(`${clipName} に ${bone} のトラックが無い`);
  console.log(`${clipName}: ${clip.duration.toFixed(2)}s, ${clip.tracks.length} トラック`);
}
const sizeKb = (buffer.byteLength / 1024).toFixed(0);
console.log(`glb サイズ ${buffer.byteLength} バイト（${sizeKb}KB）`);
if (buffer.byteLength > 1.5 * 1024 * 1024) problems.push('glb が 1.5MB を超えている');

// ---- 床と姿勢の確認 ----
const restMatrices = ANIMATED_BONES.flatMap(
  (name) => root.getObjectByName(name).matrixWorld.elements,
);
const FLOOR_Y = root.getObjectByName('Armature').getWorldPosition(new THREE.Vector3()).y;
const mixer = new THREE.AnimationMixer(root);
const actions = Object.fromEntries(
  gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)]),
);
const poseAt = (clipName, timeSec) => {
  for (const action of Object.values(actions)) action.stop();
  actions[clipName].play();
  mixer.setTime(timeSec);
  root.updateMatrixWorld(true);
};
const lowestY = () => bounds(root.getObjectByName('Bottom'), 'min').y;
const FLOOR_TOLERANCE_M = 0.02;
for (const [clipName, timeSec] of [
  ['Walk', 0],
  ['Walk', 0.25],
  ['Walk', 0.5],
  ['Walk', 0.75],
  ['Walk', 1.0],
  ['Walk', 1.5],
  ['SitDown', 0],
]) {
  poseAt(clipName, timeSec);
  const gap = lowestY() - FLOOR_Y;
  if (Math.abs(gap) > FLOOR_TOLERANCE_M)
    problems.push(`${clipName} ${timeSec}s で足が床から ${gap.toFixed(3)}m ずれている`);
}
// ボーンのワールド行列を並べたもの。つなぎ目で姿勢が飛ばないかを数値の差で比べる
const POSE_TOLERANCE = 5e-3;
const poseMatrices = () =>
  ANIMATED_BONES.flatMap((name) => root.getObjectByName(name).matrixWorld.elements);
const poseDifference = (left, right) =>
  Math.max(...left.map((value, i) => Math.abs(value - right[i])));
const expectSamePose = (description, left, right) => {
  const difference = poseDifference(left, right);
  if (difference > POSE_TOLERANCE) problems.push(`${description}（差 ${difference.toFixed(4)}）`);
};
poseAt('Walk', 0);
const walkStart = poseMatrices();
poseAt('Walk', EXPECTED_CLIPS.Walk - 0.001);
expectSamePose('Walk の終端が始端とつながらない', poseMatrices(), walkStart);
poseAt('SitDown', 0);
expectSamePose('SitDown の始端が Walk の位相 0 と一致しない', poseMatrices(), walkStart);
// SitDown の終端と Seated の先頭は、クリップ無しのノード位置（レスト）と一致する。three.js は time=duration で先頭へ戻すので 1ms 手前
poseAt('Seated', 0);
const seatedStart = poseMatrices();
poseAt('SitDown', EXPECTED_CLIPS.SitDown - 0.001);
expectSamePose('SitDown の終端が Seated の先頭と一致しない', poseMatrices(), seatedStart);
expectSamePose('Seated の先頭がレスト姿勢と一致しない', seatedStart, restMatrices);
console.log(`ボーン ${EXPECTED_BONES.length} 個、スキンメッシュ ${SKINNED.length} 個を確認`);
if (problems.length) {
  console.error('NG:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('OK: 約束のボーンと既存ノード・親子関係が揃っている');
