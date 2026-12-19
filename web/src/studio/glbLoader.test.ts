import { describe, expect, it, vi } from 'vitest';
import { Group } from 'three';
import { loadOptionalGlb } from './glbLoader';

const URL_UNDER_TEST = '/models/test.glb';
const glbBytes = (): ArrayBuffer => new TextEncoder().encode('glTF0000').buffer as ArrayBuffer;

describe('loadOptionalGlb', () => {
  it('returns the parsed scene when the file is a valid glb', async () => {
    const scene = new Group();
    const parse = vi.fn().mockResolvedValue({ scene });
    const fetchFn = vi.fn().mockResolvedValue(new Response(glbBytes()));

    const result = await loadOptionalGlb(URL_UNDER_TEST, fetchFn, parse, '代わりを使います');

    expect(result).toBe(scene);
  });

  it('throws a message including the url and reason when parsing fails', async () => {
    const parse = vi.fn().mockRejectedValue(new Error('bad json'));
    const fetchFn = vi.fn().mockResolvedValue(new Response(glbBytes()));

    await expect(loadOptionalGlb(URL_UNDER_TEST, fetchFn, parse, 'x')).rejects.toThrow(
      `${URL_UNDER_TEST} を glb として読めない: bad json`,
    );
  });
});
