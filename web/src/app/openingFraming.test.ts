import { readFileSync } from 'node:fs';
import { type Camera, type Group, type Scene, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// jsdom には WebGL が無いので、描画しない範囲（カメラの位置・向き）だけ検証する
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    setPixelRatio = vi.fn();
    setSize = vi.fn();
    setViewport = vi.fn();
    setScissor = vi.fn();
    setScissorTest = vi.fn();
    clear = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});
import { ENTRANCE_START_MS, SEATED_MS, SIT_DOWN_START_MS } from '../show/guestEntrance';
import { createAnimatedGuestAvatarFactory } from '../studio/guestAvatar';
import { findRequiredNodes } from '../studio/nodes';
import { createStudioScene } from '../studio/scene';
import { createGuestEntranceStage } from './guestEntranceStage';

const LANDSCAPE: readonly [number, number] = [1600, 900];
const PORTRAIT: readonly [number, number] = [412, 915];
const STEP_MS = 250;
/** 実物の guest-parts.glb（拡大率 1.3 の本番と同じ席・同じカメラ）で歩く全身が画面に収まるか見る */
const GUEST_PARTS_URL = new URL('../../public/models/guest-parts.glb', import.meta.url);

async function setupWithRealGuest() {
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  const bytes = readFileSync(GUEST_PARTS_URL);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(buffer as ArrayBuffer, '');
  const template = gltf.scene;
  template.animations = gltf.animations;
  const { avatar, animator } = createAnimatedGuestAvatarFactory(template)();
  const studio = createStudioScene({} as HTMLCanvasElement, {
    seated: true,
    createGuestAvatar: () => avatar,
  });
  const stage = createGuestEntranceStage({ avatar, animator, scene: studio });
  return { studio, stage, avatar };
}

/** スキンメッシュの頂点（間引き）を画面へ射影した範囲。全身が入っているかを見るのに足りる */
function projectedExtent(studio: { scene: Scene; camera: Camera }, avatar: Group) {
  studio.scene.updateMatrixWorld(true);
  studio.camera.updateMatrixWorld(true);
  const vertex = new Vector3();
  let maxAbsX = 0;
  let maxAbsY = 0;
  avatar.traverse((node) => {
    if (!(node instanceof SkinnedMesh) || !node.visible) return;
    node.skeleton.update();
    for (let i = 0; i < node.geometry.attributes.position!.count; i += 9) {
      node.getVertexPosition(i, vertex);
      vertex.applyMatrix4(node.matrixWorld).project(studio.camera);
      maxAbsX = Math.max(maxAbsX, Math.abs(vertex.x));
      maxAbsY = Math.max(maxAbsY, Math.abs(vertex.y));
    }
  });
  return { maxAbsX, maxAbsY };
}

describe('入場中のゲストの全身が画面に収まる（拡大率 1.3・実物の glb）', () => {
  let context: Awaited<ReturnType<typeof setupWithRealGuest>>;
  beforeAll(async () => {
    context = await setupWithRealGuest();
  });

  for (const [label, size] of [
    ['横画面', LANDSCAPE],
    ['縦画面', PORTRAIT],
  ] as const) {
    it(`${label}：入場開始から着席動作の終わりまで、ゲストが画角外に出ない`, () => {
      const { studio, stage, avatar } = context;
      studio.resize(size[0], size[1]);
      let worst = 0;

      for (let ms = ENTRANCE_START_MS + STEP_MS; ms < SIT_DOWN_START_MS; ms += STEP_MS) {
        stage.update(ms);
        const { maxAbsX, maxAbsY } = projectedExtent(studio, avatar);
        worst = Math.max(worst, maxAbsX, maxAbsY);
      }

      expect(worst).toBeLessThan(1);
    });

    it(`${label}：着席完了の直前と直後でカメラの位置がほぼ同じ（固定カットへ画が飛ばない）`, () => {
      const { studio, stage } = context;
      studio.resize(size[0], size[1]);
      stage.update(SEATED_MS - 1);
      const before = studio.camera.position.clone();

      stage.update(SEATED_MS);

      expect(studio.camera.position.distanceTo(before)).toBeLessThan(0.01);
    });

    it(`${label}：着席後のゲストカットで顔が画面に大きく入る（中央寄り）`, () => {
      const { studio, stage, avatar } = context;
      studio.resize(size[0], size[1]);
      stage.update(SEATED_MS);
      studio.scene.updateMatrixWorld(true);
      studio.camera.updateMatrixWorld(true);

      const ndc = findRequiredNodes(avatar)
        .faceAnchor.getWorldPosition(new Vector3())
        .project(studio.camera);

      // 縦画面は顔を上 1/3 に置く構図なので、縦方向は余裕を持たせる
      expect(Math.max(Math.abs(ndc.x), Math.abs(ndc.y))).toBeLessThan(0.5);
    });
  }
});
