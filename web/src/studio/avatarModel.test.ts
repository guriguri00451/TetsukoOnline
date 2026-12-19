import { Bone, Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createPlaceholderAvatar } from './avatar';
import { createAvatarFactory, isGlb, loadAvatarTemplate } from './avatarModel';
import { findRequiredNodes } from './nodes';

const glbBytes = (): ArrayBuffer => new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]).buffer;
const htmlBytes = (): ArrayBuffer =>
  new TextEncoder().encode('<!doctype html>').buffer as ArrayBuffer;
const respond =
  (status: number, body: ArrayBuffer = new ArrayBuffer(0)) =>
  async () =>
    new Response(status === 404 ? null : body, { status });

describe('isGlb', () => {
  it('returns true for bytes starting with glTF', () => {
    expect(isGlb(glbBytes())).toBe(true);
  });
  it('returns false for HTML', () => {
    expect(isGlb(htmlBytes())).toBe(false);
  });
  it('returns false for fewer than 4 bytes', () => {
    expect(isGlb(new ArrayBuffer(2))).toBe(false);
  });
});

describe('loadAvatarTemplate', () => {
  it('returns null on 404 without parsing', async () => {
    const parse = vi.fn();
    expect(await loadAvatarTemplate(respond(404), parse)).toBeNull();
    expect(parse).not.toHaveBeenCalled();
  });

  it('returns null on 200 with an HTML fallback body', async () => {
    const parse = vi.fn();
    expect(await loadAvatarTemplate(respond(200, htmlBytes()), parse)).toBeNull();
    expect(parse).not.toHaveBeenCalled();
  });

  it('throws naming the missing nodes when the glb lacks required nodes', async () => {
    const parse = async () => ({ scene: new Group() });
    await expect(loadAvatarTemplate(respond(200, glbBytes()), parse)).rejects.toThrow(
      /Neck.*Head.*FaceAnchor/,
    );
  });

  it('throws with the reason when parsing fails', async () => {
    const parse = async () => {
      throw new Error('bad json chunk');
    };
    await expect(loadAvatarTemplate(respond(200, glbBytes()), parse)).rejects.toThrow(
      /bad json chunk/,
    );
  });

  it('throws on a server error instead of falling back silently', async () => {
    await expect(loadAvatarTemplate(respond(500), vi.fn())).rejects.toThrow(/500/);
  });

  it('returns the parsed scene when valid', async () => {
    const scene = createPlaceholderAvatar();
    const parse = async () => ({ scene });
    expect(await loadAvatarTemplate(respond(200, glbBytes()), parse)).toBe(scene);
  });
});

describe('createAvatarFactory', () => {
  it('builds a placeholder when there is no template', () => {
    const avatar = createAvatarFactory(null)({ torsoColor: 0xff0000 });
    expect(findRequiredNodes(avatar).head).toBeInstanceOf(Bone);
  });

  it('clones the template so each avatar has its own Head', () => {
    const create = createAvatarFactory(createPlaceholderAvatar());
    const first = create({});
    const second = create({});
    const firstHead = findRequiredNodes(first).head;
    const secondHead = findRequiredNodes(second).head;
    expect(firstHead).not.toBe(secondHead);
    firstHead.rotation.y = 1;
    expect(secondHead.rotation.y).toBe(0);
  });
});
