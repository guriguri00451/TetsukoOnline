import {
  DEFAULT_GUEST_LOOK,
  HAIR_IDS,
  HAND_ACC_IDS,
  HEAD_ACC_IDS,
  SKIN_COLORS,
  type GuestLook,
} from '@tetsuko/shared';
import {
  AnimationClip,
  Bone,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  applyGuestLook,
  createAnimatedGuestAvatarFactory,
  createGuestAvatarFactory,
  createPlaceholderGuestParts,
  loadGuestPartsTemplate,
  validateGuestParts,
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

  it('scales Torso in X/Z by build and Y by height, leaving root and Neck unscaled', () => {
    const avatar = createGuestAvatarFactory(null)();
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, build: 2, height: 0 });
    const torso = avatar.getObjectByName('Torso') as Object3D;
    expect(torso.scale.toArray()).toEqual([1.12, 0.8, 1.12]);
    expect(avatar.scale.toArray()).toEqual([1, 1, 1]);
  });

  it.each([0, 1, 2] as const)('keeps root and Neck scale at 1 for height %i', (height) => {
    const avatar = createGuestAvatarFactory(null)();
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height });
    expect(avatar.scale.toArray()).toEqual([1, 1, 1]);
    expect(findRequiredNodes(avatar).neck.scale.toArray()).toEqual([1, 1, 1]);
  });

  it('places the head at world height proportional to HEIGHT_SCALES', () => {
    const avatar = createGuestAvatarFactory(null)();
    const headY = (height: 0 | 1 | 2): number => {
      applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height });
      avatar.updateMatrixWorld(true);
      return new Vector3().setFromMatrixPosition(findRequiredNodes(avatar).head.matrixWorld).y;
    };
    const normalY = headY(1);
    expect(headY(0)).toBeCloseTo(normalY * 0.8);
    expect(headY(2)).toBeCloseTo(normalY * 1.25);
  });

  it('does not accumulate Neck position across repeated and alternating heights', () => {
    const avatar = createGuestAvatarFactory(null)();
    const neck = findRequiredNodes(avatar).neck;
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height: 1 });
    const baseY = neck.position.y;
    for (const height of [2, 2, 0, 0, 2, 1, 0] as const) {
      applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height });
    }
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height: 2 });
    expect(neck.position.y).toBeCloseTo(baseY * 1.25);
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height: 1 });
    expect(neck.position.y).toBeCloseTo(baseY);
  });

  it.each([0, 2] as const)('keeps a rotated Head free of shear at height %i', (height) => {
    const avatar = createGuestAvatarFactory(null)();
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height });
    const head = findRequiredNodes(avatar).head;
    head.rotation.set(0.5, 0, 0.4);
    avatar.updateMatrixWorld(true);
    const axes = [new Vector3(), new Vector3(), new Vector3()];
    head.matrixWorld.extractBasis(axes[0] as Vector3, axes[1] as Vector3, axes[2] as Vector3);
    expect(Math.abs((axes[0] as Vector3).dot(axes[1] as Vector3))).toBeLessThan(1e-6);
    expect(Math.abs((axes[1] as Vector3).dot(axes[2] as Vector3))).toBeLessThan(1e-6);
    expect(Math.abs((axes[0] as Vector3).dot(axes[2] as Vector3))).toBeLessThan(1e-6);
  });

  it('keeps hand accessories at unit world Y scale for every height', () => {
    const avatar = createGuestAvatarFactory(null)();
    for (const height of [0, 1, 2] as const) {
      applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height, handAcc: 'mic' });
      avatar.updateMatrixWorld(true);
      const acc = avatar.getObjectByName('HandAcc_mic') as Object3D;
      expect(new Vector3().setFromMatrixScale(acc.matrixWorld).y).toBeCloseTo(1);
    }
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

describe('applyGuestLook with a rigged avatar', () => {
  const createRiggedAvatar = (): Group => {
    const avatar = createGuestAvatarFactory(null)();
    const armature = new Group();
    armature.name = 'Armature';
    avatar.add(armature);
    return avatar;
  };

  it('scales Armature by build/height and Neck by their inverse', () => {
    const avatar = createRiggedAvatar();
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, build: 2, height: 0 });
    const armature = avatar.getObjectByName('Armature') as Object3D;
    expect(armature.scale.toArray()).toEqual([1.12, 0.8, 1.12]);
    const neckScale = findRequiredNodes(avatar).neck.scale;
    expect(neckScale.toArray()).toEqual([1 / 1.12, 1 / 0.8, 1 / 1.12]);
  });

  it('leaves Torso, HandAcc and Neck position uncorrected', () => {
    const avatar = createRiggedAvatar();
    const neck = findRequiredNodes(avatar).neck;
    const neckY = neck.position.y;
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height: 2, handAcc: 'mic' });
    expect((avatar.getObjectByName('HandAcc_mic') as Object3D).scale.toArray()).toEqual([1, 1, 1]);
    expect((avatar.getObjectByName('Torso') as Object3D).scale.toArray()).toEqual([1, 1, 1]);
    expect(neck.position.y).toBe(neckY);
  });

  it('does not accumulate scale or Head position across repeated applications', () => {
    const avatar = createRiggedAvatar();
    const head = findRequiredNodes(avatar).head;
    applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height: 1 });
    const headY = head.position.y;
    for (const height of [2, 2, 0, 2] as const) {
      applyGuestLook(avatar, { ...DEFAULT_GUEST_LOOK, height, build: 2 });
    }
    expect((avatar.getObjectByName('Armature') as Object3D).scale.y).toBe(1.25);
    expect(head.position.y).toBeCloseTo(headY * 1.25);
  });
});

const RIG_BONES = [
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

// Hips の Y を 0→1（Walk 1 秒）、0→-1（SitDown 2 秒）、一定（Seated 1 秒）で動かすダミー
const dummyClips = (): AnimationClip[] => [
  new AnimationClip('Walk', 1, [
    new VectorKeyframeTrack('Hips.position', [0, 1], [0, 0, 0, 0, 1, 0]),
  ]),
  new AnimationClip('SitDown', 2, [
    new VectorKeyframeTrack('Hips.position', [0, 2], [0, 0, 0, 0, -1, 0]),
  ]),
  new AnimationClip('Seated', 1, [
    new VectorKeyframeTrack('Hips.position', [0, 1], [0, -1, 0, 0, -1, 0]),
  ]),
];

const createRiggedParts = (): Group => {
  const scene = createPlaceholderGuestParts();
  for (const name of RIG_BONES) {
    const bone = new Bone();
    bone.name = name;
    scene.add(bone);
  }
  scene.animations = dummyClips();
  return scene;
};

const hipsY = (avatar: Object3D): number => (avatar.getObjectByName('Hips') as Bone).position.y;

describe('validateGuestParts rig', () => {
  it('passes a glb without any bones or clips (falls back later)', () => {
    expect(() => validateGuestParts(createPlaceholderGuestParts())).not.toThrow();
  });

  it('passes a complete rig', () => {
    expect(() => validateGuestParts(createRiggedParts())).not.toThrow();
  });

  it('reports several missing bones and clips in a single error', () => {
    const scene = createRiggedParts();
    scene.getObjectByName('Hips')?.removeFromParent();
    scene.getObjectByName('Foot_L')?.removeFromParent();
    scene.animations = scene.animations.filter((clip) => clip.name === 'Walk');
    let message = '';
    try {
      validateGuestParts(scene);
    } catch (cause) {
      message = (cause as Error).message;
    }
    expect(message).toMatch(/ボーン Hips.*ボーン Foot_L.*クリップ SitDown.*クリップ Seated/s);
  });

  it('rejects clips without any bones', () => {
    const scene = createPlaceholderGuestParts();
    scene.animations = dummyClips();
    expect(() => validateGuestParts(scene)).toThrow(/ボーン Hips/);
  });

  it('rejects bones without any clips', () => {
    const scene = createRiggedParts();
    scene.animations = [];
    expect(() => validateGuestParts(scene)).toThrow(/クリップ Walk.*クリップ SitDown/s);
  });
});

describe('loadGuestPartsTemplate animations', () => {
  it('carries the parsed clips on the returned scene', async () => {
    const scene = createRiggedParts();
    scene.animations = [];
    const animations = dummyClips();
    const loaded = await loadGuestPartsTemplate(respond(200, glbBytes()), async () => ({
      scene,
      animations,
    }));
    expect(loaded?.animations).toHaveLength(3);
  });
});

describe('createAnimatedGuestAvatarFactory', () => {
  it('uses the placeholder bob when there is no glb', () => {
    const { avatar, animator } = createAnimatedGuestAvatarFactory(null)();
    animator.setTime('Walk', 0.125);
    expect(animator.isRigged).toBe(false);
    expect(avatar.position.y).toBeGreaterThan(0);
  });

  it('is the same pose for the same time in the fallback', () => {
    const { avatar, animator } = createAnimatedGuestAvatarFactory(null)();
    animator.setTime('Walk', 0.125);
    const first = avatar.position.y;
    animator.setTime('Walk', 3);
    animator.setTime('Walk', 0.125);
    expect(avatar.position.y).toBe(first);
  });

  it('keeps the fallback still while seated', () => {
    const { avatar, animator } = createAnimatedGuestAvatarFactory(null)();
    animator.setTime('Seated', 0.125);
    expect(avatar.position.y).toBe(0);
  });

  it('falls back for a glb without animations', () => {
    const { animator } = createAnimatedGuestAvatarFactory(createPlaceholderGuestParts())();
    expect(animator.isRigged).toBe(false);
  });

  it('poses Walk from the time given', () => {
    const { avatar, animator } = createAnimatedGuestAvatarFactory(createRiggedParts())();
    animator.setTime('Walk', 0.25);
    expect(hipsY(avatar)).toBeCloseTo(0.25);
  });

  it('loops Walk after its duration', () => {
    const { avatar, animator } = createAnimatedGuestAvatarFactory(createRiggedParts())();
    animator.setTime('Walk', 2.25);
    expect(hipsY(avatar)).toBeCloseTo(0.25);
  });

  it('holds the last SitDown pose after its end', () => {
    const { avatar, animator } = createAnimatedGuestAvatarFactory(createRiggedParts())();
    animator.setTime('SitDown', 5);
    expect(hipsY(avatar)).toBeCloseTo(-1);
  });

  it('can rewind SitDown after it reached the end', () => {
    const { avatar, animator } = createAnimatedGuestAvatarFactory(createRiggedParts())();
    animator.setTime('SitDown', 5);
    animator.setTime('SitDown', 1);
    expect(hipsY(avatar)).toBeCloseTo(-0.5);
  });

  it('switches clips by name and loops Seated', () => {
    const { avatar, animator } = createAnimatedGuestAvatarFactory(createRiggedParts())();
    animator.setTime('Walk', 0.5);
    animator.setTime('Seated', 3.5);
    expect(hipsY(avatar)).toBeCloseTo(-1);
  });

  it('animates each copy independently', () => {
    const create = createAnimatedGuestAvatarFactory(createRiggedParts());
    const first = create();
    const second = create();
    first.animator.setTime('Walk', 0.75);
    second.animator.setTime('Walk', 0.25);
    expect(hipsY(first.avatar)).toBeCloseTo(0.75);
  });
});
