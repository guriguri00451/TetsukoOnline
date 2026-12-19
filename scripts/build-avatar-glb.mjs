// web/assets/TetsukoV1/tetsuko_deformed.glb を、アプリの約束（docs/wiki/tech/avatar-node-contract.md）に
// 合わせて web/public/models/avatar.glb へ変換する。バイナリ部（頂点・マテリアル）は触らず JSON のノード構造だけ組み替える。
//
// 使い方: node scripts/build-avatar-glb.mjs
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import { stdout } from 'node:process';

const SOURCE_PATH = 'web/assets/TetsukoV1/tetsuko_deformed.glb';
const OUTPUT_PATH = 'web/public/models/avatar.glb';

const GLB_HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;
const JSON_CHUNK_TYPE = 0x4e4f534a;
const CHUNK_ALIGNMENT = 4;
const SPACE = 0x20;

/** 元モデルは床が原点。約束は座面が原点なので、座面の高さ分だけ下げる */
const SEAT_HEIGHT_M = 0.55;
/**
 * スタジオのカメラ・席の間隔は仮モデル（座って頭頂まで約 0.8m）基準で組んである。
 * 元モデルは座高 1.4m 近くあるので、全体を縮めて同じ寸法感にする。
 */
const MODEL_SCALE = 0.6;
/** 回転の支点（元モデルの座標）。首の付け根と、頭の中心寄り */
const NECK_PIVOT = [0, 1.17, 0];
const HEAD_PIVOT = [0, 1.29, 0];
/**
 * 顔メッシュ（cm 単位）を載せる位置と倍率。デフォルメで頭が大きい（幅約 0.5m）ので、
 * 標準の 0.01 では顔が小さすぎる。Head 基準。
 */
const FACE_ANCHOR_POSITION = [0, 0.14, 0.21];
/**
 * 肌の楕円体（'face'）を後ろへ引く量（元モデルの m）。引かないと、顔メッシュの頬や輪郭が楕円体の内側に入り、
 * 深度テストで隠れて鼻先しか見えなくなる（顔メッシュは楕円体の表面より前に出す必要がある）
 */
const SKIN_SHIFT_BACK_M = 0.08;
const FACE_ANCHOR_SCALE = 0.026;

/** 椅子はスタジオ側の道具立てなのでモデルには含めない（ノード名の約束：スタジオ側ノードは含めない） */
const isChairNode = (name) => name.startsWith('chair_');
/** 目・鼻・口はカメラ映像の顔メッシュが入るので要らない（約束：頭は後頭部と髪だけでいい） */
const FACE_FEATURE_NAMES = new Set([
  'nose',
  'cheek_-1',
  'cheek_1',
  'lips',
  'teeth',
  'mouth_shadow',
]);
const isFaceFeatureNode = (name) =>
  FACE_FEATURE_NAMES.has(name) ||
  /^(eye_white|pupil|eye_highlight|eyeliner|eyelid_line)_/.test(name);
/** 頭と一緒に動かす部品（髪・耳飾り・頭の肌）。首より下は動かさない */
const isHeadPart = (name) => name === 'face' || /^(hair_|bangs|topknot|earring_)/.test(name);

function readGlb(path) {
  const bytes = readFileSync(path);
  const jsonLength = bytes.readUInt32LE(GLB_HEADER_BYTES);
  const jsonStart = GLB_HEADER_BYTES + CHUNK_HEADER_BYTES;
  const jsonEnd = jsonStart + jsonLength;
  return {
    json: JSON.parse(bytes.subarray(jsonStart, jsonEnd).toString('utf8')),
    rest: bytes.subarray(jsonEnd),
  };
}

function writeGlb(path, json, rest) {
  let jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
  const padding = (CHUNK_ALIGNMENT - (jsonBytes.length % CHUNK_ALIGNMENT)) % CHUNK_ALIGNMENT;
  jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(padding, SPACE)]);

  const header = Buffer.alloc(GLB_HEADER_BYTES + CHUNK_HEADER_BYTES);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + jsonBytes.length + rest.length, 8);
  header.writeUInt32LE(jsonBytes.length, GLB_HEADER_BYTES);
  header.writeUInt32LE(JSON_CHUNK_TYPE, GLB_HEADER_BYTES + 4);
  writeFileSync(path, Buffer.concat([header, jsonBytes, rest]));
}

const subtract = (a, b) => a.map((value, index) => value - b[index]);

function restructure(json) {
  const sourceNodes = json.nodes;
  const kept = sourceNodes.filter(
    (node) => !isChairNode(node.name) && !isFaceFeatureNode(node.name),
  );

  // 部品の translation は親が回転・拡縮しない前提で、親のピボットを引くだけで相対位置にできる
  const withParentOffset = (node, parentPivot) => {
    const [x, y, z] = node.translation ?? [0, 0, 0];
    const shiftedZ = node.name === 'face' ? z - SKIN_SHIFT_BACK_M : z;
    return { ...node, translation: subtract([x, y, shiftedZ], parentPivot) };
  };

  const bodyNodes = kept.filter((node) => !isHeadPart(node.name));
  const headNodes = kept
    .filter((node) => isHeadPart(node.name))
    .map((node) => withParentOffset(node, HEAD_PIVOT));

  const nodes = [];
  const push = (node) => nodes.push(node) - 1;

  const rootIndex = push({
    name: 'Tetsuko',
    // glTF の translation は自分の scale の影響を受けないので、縮小後の高さで下げる
    translation: [0, -SEAT_HEIGHT_M * MODEL_SCALE, 0],
    scale: [MODEL_SCALE, MODEL_SCALE, MODEL_SCALE],
    children: [],
  });
  const bodyIndices = bodyNodes.map(push);
  const neckIndex = push({ name: 'Neck', translation: NECK_PIVOT, children: [] });
  const headIndex = push({
    name: 'Head',
    translation: subtract(HEAD_PIVOT, NECK_PIVOT),
    children: [],
  });
  const faceAnchorIndex = push({
    name: 'FaceAnchor',
    translation: FACE_ANCHOR_POSITION,
    scale: [FACE_ANCHOR_SCALE, FACE_ANCHOR_SCALE, FACE_ANCHOR_SCALE],
  });
  const headPartIndices = headNodes.map(push);

  nodes[rootIndex].children = [...bodyIndices, neckIndex];
  nodes[neckIndex].children = [headIndex];
  nodes[headIndex].children = [faceAnchorIndex, ...headPartIndices];

  json.nodes = nodes;
  json.scenes = [{ name: 'Scene', nodes: [rootIndex] }];
  json.scene = 0;
  return { total: nodes.length, removed: sourceNodes.length - kept.length };
}

const { json, rest } = readGlb(SOURCE_PATH);
const { total, removed } = restructure(json);
writeGlb(OUTPUT_PATH, json, rest);
stdout.write(`${OUTPUT_PATH} を作った（ノード ${total}、椅子・目鼻口 ${removed} 個を除外）\n`);
