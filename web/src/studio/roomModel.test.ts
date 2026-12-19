import { Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { loadRoom, ROOM_MODEL_URL } from './roomModel';

const glbBytes = (): ArrayBuffer => new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]).buffer;
const htmlBytes = (): ArrayBuffer =>
  new TextEncoder().encode('<!doctype html>').buffer as ArrayBuffer;
const respond =
  (status: number, body: ArrayBuffer = new ArrayBuffer(0)) =>
  async () =>
    new Response(status === 404 ? null : body, { status });

describe('loadRoom', () => {
  it('returns null on 404 without parsing', async () => {
    const parse = vi.fn();
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    expect(await loadRoom(respond(404), parse)).toBeNull();
    expect(parse).not.toHaveBeenCalled();
  });

  it('returns null when the SPA fallback serves HTML with 200', async () => {
    const parse = vi.fn();
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    expect(await loadRoom(respond(200, htmlBytes()), parse)).toBeNull();
    expect(parse).not.toHaveBeenCalled();
  });

  it('throws with the HTTP status on a non-404 error', async () => {
    await expect(loadRoom(respond(500), vi.fn())).rejects.toThrow(/HTTP 500/);
  });

  it('throws with the reason when the glb cannot be parsed', async () => {
    const parse = async (): Promise<{ scene: Group }> => {
      throw new Error('bad chunk');
    };
    await expect(loadRoom(respond(200, glbBytes()), parse)).rejects.toThrow(/bad chunk/);
  });

  it('returns the parsed scene and requests the fixed room path', async () => {
    const scene = new Group();
    const fetchFn = vi.fn(respond(200, glbBytes()));
    expect(await loadRoom(fetchFn, async () => ({ scene }))).toBe(scene);
    expect(fetchFn).toHaveBeenCalledWith(ROOM_MODEL_URL);
  });
});
