import { canonicalFace } from './canonicalFace';
import { FACE_MESH_VERTEX_COUNT, landmarksToTexcoords } from './landmarks';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { shouldSkipUnwrap } from './pose';

export const UNWRAP_TEXTURE_SIZE = 512;

const VERTEX_SHADER = `
attribute vec2 aUv;
attribute vec2 aTexcoord;
varying vec2 vTexcoord;
void main() {
  // 頂点位置 = その頂点の UV（obj の v は上向きなので、そのままクリップ空間の y 上向きに対応する）
  gl_Position = vec4(aUv * 2.0 - 1.0, 0.0, 1.0);
  vTexcoord = aTexcoord;
}`;

const FRAGMENT_SHADER = `
precision mediump float;
uniform sampler2D uVideo;
varying vec2 vTexcoord;
void main() {
  gl_FragColor = texture2D(uVideo, vTexcoord);
}`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (shader === null) throw new Error('failed to create WebGL shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) !== true) {
    const log = gl.getShaderInfoLog(shader) ?? '';
    gl.deleteShader(shader);
    throw new Error(`shader compile failed: ${log}`);
  }
  return shader;
}

/**
 * カメラ映像の顔を canonical UV 配置に貼り直す。Three.js とは別の素の WebGL コンテキストを使う。
 * 顔ロスト・横向きすぎのときは何も描かず、canvas は前回の絵を保持する。
 */
export class FaceUnwrapper {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderingContext;
  private readonly program: WebGLProgram;
  private readonly uvBuffer: WebGLBuffer;
  private readonly indexBuffer: WebGLBuffer;
  private readonly texcoordBuffer: WebGLBuffer;
  private readonly videoTexture: WebGLTexture;
  private readonly texcoords = new Float32Array(FACE_MESH_VERTEX_COUNT * 2);
  private readonly indexCount = canonicalFace.indices.length;

  constructor(canvas: HTMLCanvasElement = document.createElement('canvas')) {
    canvas.width = UNWRAP_TEXTURE_SIZE;
    canvas.height = UNWRAP_TEXTURE_SIZE;
    this.canvas = canvas;

    // preserveDrawingBuffer: true が必要。既定（false）だと合成後にバッファがクリアされ、
    // 描画をスキップしたフレームで canvas が空になり、captureStream から黒/透明が流れてしまう。
    // 「スキップ時は前回の絵を保持する」（TECH 3.3）ためにバッファを残す。
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, alpha: false });
    if (gl === null) throw new Error('WebGL is not available: failed to create unwrap context');
    this.gl = gl;

    const program = gl.createProgram();
    if (program === null) throw new Error('failed to create WebGL program');
    const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    // WHY: リンク後のシェーダはプログラムが保持するので不要。成否に関わらずここで解放する。
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
      const log = gl.getProgramInfoLog(program) ?? '';
      gl.deleteProgram(program);
      throw new Error(`program link failed: ${log}`);
    }
    this.program = program;
    gl.useProgram(program);

    // UV とインデックスは固定なので初期化時に 1 回だけ転送する
    const uvData = new Float32Array(canonicalFace.uvs.flatMap(([u, v]) => [u, v]));
    this.uvBuffer = this.bindAttribute('aUv', uvData, gl.STATIC_DRAW);
    const indexBuffer = gl.createBuffer();
    if (indexBuffer === null) throw new Error('failed to create index buffer');
    this.indexBuffer = indexBuffer;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(canonicalFace.indices), gl.STATIC_DRAW);

    // ランドマークは毎フレーム bufferSubData で更新する
    this.texcoordBuffer = this.bindAttribute('aTexcoord', this.texcoords, gl.DYNAMIC_DRAW);

    const texture = gl.createTexture();
    if (texture === null) throw new Error('failed to create video texture');
    this.videoTexture = texture;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    // 映像は NPOT なので CLAMP + LINEAR（mipmap なし）が必須（WebGL1）
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // WHY: 映像の最上行を t=1 に置く。landmarksToTexcoords が t = 1 - y に反転して詰めるので、
    // この設定とセットで顔が正立する（片方だけ変えると上下反転する）。この設定はここだけで、毎フレーム変更しない。
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.uniform1i(gl.getUniformLocation(program, 'uVideo'), 0);
    gl.viewport(0, 0, UNWRAP_TEXTURE_SIZE, UNWRAP_TEXTURE_SIZE);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /**
   * 描画したら true、スキップ（顔ロスト・横向きすぎ）したら false。
   * 送るテクスチャは鏡像にしない（鏡像は表示側の CSS）。
   */
  unwrap(
    video: HTMLVideoElement,
    landmarks: readonly NormalizedLandmark[] | null,
    yawPitchDeg: { yawDeg: number; pitchDeg: number } | null,
  ): boolean {
    if (landmarks === null || yawPitchDeg === null) return false;
    if (shouldSkipUnwrap(yawPitchDeg.yawDeg, yawPitchDeg.pitchDeg)) return false;

    const gl = this.gl;
    landmarksToTexcoords(landmarks, this.texcoords);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.texcoordBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.texcoords);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    return true;
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteTexture(this.videoTexture);
    gl.deleteBuffer(this.texcoordBuffer);
    gl.deleteBuffer(this.uvBuffer);
    gl.deleteBuffer(this.indexBuffer);
    gl.deleteProgram(this.program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private bindAttribute(name: string, data: Float32Array, usage: number): WebGLBuffer {
    const gl = this.gl;
    const buffer = gl.createBuffer();
    if (buffer === null) throw new Error(`failed to create buffer for ${name}`);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    const location = gl.getAttribLocation(this.program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    return buffer;
  }
}
