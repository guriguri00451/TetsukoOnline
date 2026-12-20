import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { validateGuestParts } from './guestAvatar';

// glb が無い環境でもスキップしない。readFileSync が失敗してテストが落ちる（約束を満たす実物が必須）
const GUEST_PARTS_URL = new URL('../../public/models/guest-parts.glb', import.meta.url);

describe('実物の guest-parts.glb', () => {
  it('パースして validateGuestParts を通り、約束のクリップが入っている', async () => {
    const bytes = readFileSync(GUEST_PARTS_URL);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

    const gltf = await new GLTFLoader().parseAsync(buffer as ArrayBuffer, '');

    expect(() => validateGuestParts(gltf.scene, gltf.animations)).not.toThrow();
    expect(gltf.animations.map((clip) => clip.name).sort()).toEqual(['Seated', 'SitDown', 'Walk']);
  });
});
