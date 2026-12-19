import {
  DEFAULT_GUEST_LOOK,
  HAIR_IDS,
  HAND_ACC_IDS,
  HEAD_ACC_IDS,
  SKIN_COLORS,
  type GuestLook,
} from '@tetsuko/shared';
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

  it('throws naming a missing HandAcc node when only that node is absent', async () => {
    const scene = createPlaceholderGuestParts();
    const handAcc = scene.getObjectByName('HandAcc_bear') as Object3D;
    handAcc.removeFromParent();
    await expect(
      loadGuestPartsTemplate(respond(200, glbBytes()), async () => ({ scene })),
    ).rejects.toThrow(/HandAcc_bear/);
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
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, hair: 'afro' });
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, hair: 'mohawk' });
    expect(visibleNames(avatar, 'Hair_')).toEqual(['Hair_mohawk']);
  });

  it('hides every accessory when set to none', () => {
    const avatar = createGuestAvatarFactory(null)();
    applyGuestLook(avatar, {
      ...DEFAULT_GUEST_LOOK,
      headAcc: 'crown',
      faceAcc: 'round_glasses',
      earAcc: 'hoop',
      handAcc: 'mic',
    });
    applyGuestLook(avatar, DEFAULT_GUEST_LOOK);
    expect(visibleNames(avatar, 'HeadAcc_')).toEqual([]);
    expect(visibleNames(avatar, 'FaceAcc_')).toEqual([]);
    expect(visibleNames(avatar, 'EarAcc_')).toEqual([]);
    expect(visibleNames(avatar, 'HandAcc_')).toEqual([]);
  });

  it('puts every hand accessory under Torso', () => {
    const avatar = createGuestAvatarFactory(null)();
    const torso = avatar.getObjectByName('Torso') as Object3D;
    for (const id of HAND_ACC_IDS) {
      expect((avatar.getObjectByName(`HandAcc_${id}`) as Object3D).parent).toBe(torso);
    }
  });

  it('shows only the chosen hand accessory', () => {
    const avatar = createGuestAvatarFactory(null)();
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, handAcc: 'sensu' });
    expect(visibleNames(avatar, 'HandAcc_')).toEqual(['HandAcc_sensu']);
  });

  it('offsets hats by only the last hairstyle hatLift, not the sum', () => {
    const avatar = createGuestAvatarFactory(null)();
    const hat = avatar.getObjectByName('HeadAcc_crown') as Object3D;
    const baseY = hat.position.y;
    const liftOf = (hair: string): number =>
      (avatar.getObjectByName(`Hair_${hair}`) as Object3D).userData.hatLift as number;

    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, hair: 'afro', headAcc: 'crown' });
    expect(hat.position.y).toBeCloseTo(baseY + liftOf('afro'));
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, hair: 'chonmage', headAcc: 'crown' });
    expect(hat.position.y).toBeCloseTo(baseY + liftOf('chonmage'));
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, hair: 'bald', headAcc: 'crown' });
    expect(hat.position.y).toBeCloseTo(baseY);
  });

  it('moves every hat node by the same hatLift', () => {
    const avatar = createGuestAvatarFactory(null)();
    const hats = HEAD_ACC_IDS.map((id) => avatar.getObjectByName(`HeadAcc_${id}`) as Object3D);
    const baseYs = hats.map((hat) => hat.position.y);
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, hair: 'moriage' });
    hats.forEach((hat, index) => {
      expect(hat.position.y).toBeGreaterThan(baseYs[index] as number);
    });
  });

  it('puts the glasses under FaceAnchor', () => {
    const avatar = createGuestAvatarFactory(null)();
    const glasses = avatar.getObjectByName('FaceAcc_star_sunglasses') as Object3D;
    expect(glasses.parent).toBe(findRequiredNodes(avatar).faceAnchor);
  });

  it('scales Torso in X and Z only and the root in Y only, cancelling it at Neck', () => {
    const avatar = createGuestAvatarFactory(null)();
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, build: 2, height: 0 });
    const torso = avatar.getObjectByName('Torso') as Object3D;
    expect(torso.scale.toArray()).toEqual([1.12, 1, 1.12]);
    expect(avatar.scale.toArray()).toEqual([1, 0.8, 1]);
    expect(findRequiredNodes(avatar).neck.scale.y * 0.8).toBeCloseTo(1);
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
