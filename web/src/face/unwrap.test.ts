import { describe, expect, it, vi } from 'vitest';
import { FaceUnwrapper } from './unwrap';

function createMockGl() {
  let handleCount = 0;
  const handle = () => ({ id: ++handleCount });
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    ARRAY_BUFFER: 5,
    ELEMENT_ARRAY_BUFFER: 6,
    createProgram: vi.fn(handle),
    createShader: vi.fn(handle),
    createBuffer: vi.fn(handle),
    createTexture: vi.fn(handle),
    getShaderParameter: vi.fn(() => true),
    getProgramParameter: vi.fn(() => true),
    getAttribLocation: vi.fn(() => 0),
    getUniformLocation: vi.fn(() => ({})),
    getExtension: vi.fn(() => null),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    useProgram: vi.fn(),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    bindTexture: vi.fn(),
    texParameteri: vi.fn(),
    pixelStorei: vi.fn(),
    uniform1i: vi.fn(),
    viewport: vi.fn(),
    clearColor: vi.fn(),
    clear: vi.fn(),
    deleteShader: vi.fn(),
    deleteBuffer: vi.fn(),
    deleteProgram: vi.fn(),
    deleteTexture: vi.fn(),
  };
  return gl;
}

function createUnwrapper() {
  const gl = createMockGl();
  const canvas = { getContext: vi.fn(() => gl) } as unknown as HTMLCanvasElement;
  return { gl, unwrapper: new FaceUnwrapper(canvas) };
}

describe('FaceUnwrapper', () => {
  it('リンク後に頂点・フラグメント両方のシェーダを解放する', () => {
    const { gl } = createUnwrapper();
    expect(gl.deleteShader).toHaveBeenCalledTimes(2);
  });

  it('dispose で aUv・aTexcoord・index の 3 バッファをすべて解放する', () => {
    const { gl, unwrapper } = createUnwrapper();
    const created = gl.createBuffer.mock.results.map((result) => result.value);
    unwrapper.dispose();
    const deleted = gl.deleteBuffer.mock.calls.map((call) => call[0]);
    expect(deleted).toHaveLength(3);
    expect(new Set(deleted)).toEqual(new Set(created));
  });

  it('dispose でプログラムとテクスチャを解放する', () => {
    const { gl, unwrapper } = createUnwrapper();
    unwrapper.dispose();
    expect(gl.deleteProgram).toHaveBeenCalledTimes(1);
    expect(gl.deleteTexture).toHaveBeenCalledTimes(1);
  });
});
