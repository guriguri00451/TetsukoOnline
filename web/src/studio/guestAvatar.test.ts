import { DEFAULT_GUEST_LOOK, HAIR_IDS, SKIN_COLORS, type GuestLook } from '@tetsuko/shared';
import { Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  applyGuestLook,
  createGuestAvatarFactory,
  createPlaceholderGuestParts,
  loadGuestPartsTemplate,
} from './guestAvatar';
import { findRequiredNodes } from './nodes';

const glbBytes = (): ArrayBuffer => new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]).buffer;
const htmlBytes = (): ArrayBuffer =>
  new TextEncoder().encode('<!doctype html>').buffer as ArrayBuffer;
const respond =
  (status: number, body: ArrayBuffer = new ArrayBuffer(0)) =>
  async () =>
    new Response(status === 404 ? null : body, { status });

const visibleNames = (avatar: Object3D, prefix: string): string[] => {
  const names: string[] = [];
  avatar.traverse((node) => {
    if (node.name.startsWith(prefix) && node.visible) names.push(node.name);
  });
  return names;
};

const skinColorOf = (avatar: Object3D): number => {
  const body = avatar.getObjectByName('Body') as Mesh;
  return (body.material as MeshStandardMaterial).color.getHex();
};

describe('loadGuestPartsTemplate', () => {
  it('returns null on 404 without parsing', async () => {
    const parse = vi.fn();
    expect(await loadGuestPartsTemplate(respond(404), parse)).toBeNull();
    expect(parse).not.toHaveBeenCalled();
  });

  it('returns null on 200 with an HTML fallback body', async () => {
    expect(await loadGuestPartsTemplate(respond(200, htmlBytes()), vi.fn())).toBeNull();
  });

  it('throws on a server error', async () => {
    await expect(loadGuestPartsTemplate(respond(500), vi.fn())).rejects.toThrow('HTTP 500');
  });

  it('throws when the glb cannot be parsed', async () => {
    const parse = async (): Promise<never> => {
      throw new Error('bad');
    };
    await expect(loadGuestPartsTemplate(respond(200, glbBytes()), parse)).rejects.toThrow(
      '読めない',
    );
  });

  it('throws naming the missing nodes and materials', async () => {
    const scene = new Group();
    await expect(
      loadGuestPartsTemplate(respond(200, glbBytes()), async () => ({ scene })),
    ).rejects.toThrow(/Hair_short.*Top_tshirt.*マテリアル Hair/s);
  });

  it('returns the scene when all parts exist', async () => {
    const scene = createPlaceholderGuestParts();
    const loaded = await loadGuestPartsTemplate(respond(200, glbBytes()), async () => ({ scene }));
    expect(loaded).toBe(scene);
  });
});

describe('createGuestAvatarFactory', () => {
  it('does not change the other avatar when one avatar color changes', () => {
    const create = createGuestAvatarFactory(null);
    const first = create();
    const second = create();
    const before = skinColorOf(second);
    applyGuestLook(first, { ...DEFAULT_GUEST_LOOK, skin: 5 });
    expect(skinColorOf(first)).not.toBe(before);
    expect(skinColorOf(second)).toBe(before);
  });

  it('keeps the required nodes in each copy', () => {
    expect(() => findRequiredNodes(createGuestAvatarFactory(null)())).not.toThrow();
  });
});

describe('applyGuestLook', () => {
  it('shows exactly one hair after being applied twice with different hairstyles', () => {
    const avatar = createGuestAvatarFactory(null)();
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, hair: 'long' });
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, hair: 'curly' });
    expect(visibleNames(avatar, 'Hair_')).toEqual(['Hair_curly']);
  });

  it('hides every accessory when set to none', () => {
    const avatar = createGuestAvatarFactory(null)();
    applyGuestLook(avatar, {
      ...DEFAULT_GUEST_LOOK,
      headAcc: 'cap',
      faceAcc: 'round_glasses',
      earAcc: 'hoop',
    });
    applyGuestLook(avatar, DEFAULT_GUEST_LOOK);
    expect(visibleNames(avatar, 'HeadAcc_')).toEqual([]);
    expect(visibleNames(avatar, 'FaceAcc_')).toEqual([]);
    expect(visibleNames(avatar, 'EarAcc_')).toEqual([]);
  });

  it('puts the glasses under FaceAnchor', () => {
    const avatar = createGuestAvatarFactory(null)();
    const glasses = avatar.getObjectByName('FaceAcc_square_glasses') as Object3D;
    expect(glasses.parent).toBe(findRequiredNodes(avatar).faceAnchor);
  });

  it('scales Torso in X and Z only and the root uniformly', () => {
    const avatar = createGuestAvatarFactory(null)();
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, build: 2, height: 0 });
    const torso = avatar.getObjectByName('Torso') as Object3D;
    expect(torso.scale.toArray()).toEqual([1.12, 1, 1.12]);
    expect(avatar.scale.toArray()).toEqual([0.92, 0.92, 0.92]);
  });

  it('gives the same result when applied repeatedly', () => {
    const avatar = createGuestAvatarFactory(null)();
    const look: GuestLook = { ...DEFAULT_GUEST_LOOK, build: 0, skin: 2 };
    applyGuestLook(avatar, look);
    applyGuestLook(avatar, look);
    expect((avatar.getObjectByName('Torso') as Object3D).scale.x).toBe(0.9);
    expect(skinColorOf(avatar)).toBe(
      Number.parseInt((SKIN_COLORS[2] as { hex: string }).hex.slice(1), 16),
    );
  });

  it('makes every hairstyle in the catalog visible alone', () => {
    const avatar = createGuestAvatarFactory(null)();
    for (const hair of HAIR_IDS) {
      applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, hair });
      expect(visibleNames(avatar, 'Hair_')).toEqual([`Hair_${hair}`]);
    }
  });
});
