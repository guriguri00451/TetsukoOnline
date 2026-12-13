import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  type Texture,
} from 'three';
import { canonicalFace } from '../face/canonicalFace';
import { computeJawWeights } from '../face/jaw';
import { computeMouthDarkness, extractMouthInteriorTriangles } from '../face/mouth';

export interface FaceMesh {
  /** material[0] = 顔のテクスチャ、material[1] = 口の中の色（geometry.groups と対応） */
  mesh: Mesh<BufferGeometry, MeshBasicMaterial[]>;
  /** 口の中に重ねる色。不透明度は setJawOpen が決める */
  mouthMaterial: MeshBasicMaterial;
  setTexture(texture: Texture | null): void;
  /** jawOpen（0〜1）に応じてあごの頂点だけ下げる。UV は変えない */
  setJawOpen(value: number): void;
  /** 現在のあごの下降量（cm）。デバッグ表示用 */
  getJawDropCm(): number;
  dispose(): void;
}

/** 最大下降量（cm）の仮のデフォルト。実測で決め直す（?jawDrop= で上書き） */
export const DEFAULT_MAX_JAW_DROP_CM = 3;
/** ?jawDrop= に許す上限（cm）。顔の高さ（約 18cm）を超えるような値は誤入力として弾く */
const MAX_ALLOWED_JAW_DROP_CM = 10;
const JAW_DROP_PARAM = 'jawDrop';

/** URL の ?jawDrop=<cm> を解釈する。不正（数値でない・負・上限超え）なら警告してデフォルトを使う */
export function resolveMaxJawDropCm(search: string): number {
  const raw = new URLSearchParams(search).get(JAW_DROP_PARAM);
  if (raw === null) return DEFAULT_MAX_JAW_DROP_CM;
  const parsed = raw.trim() === '' ? Number.NaN : Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_ALLOWED_JAW_DROP_CM) {
    console.warn(
      `?${JAW_DROP_PARAM}=${raw} は無効です（0〜${MAX_ALLOWED_JAW_DROP_CM} の数値 cm）。デフォルトの ${DEFAULT_MAX_JAW_DROP_CM}cm を使います`,
    );
    return DEFAULT_MAX_JAW_DROP_CM;
  }
  return parsed;
}

/**
 * 口の中に重ねる色の仮のデフォルト（暗い赤茶）。実機で決め直す（?mouthColor= で上書き）。
 * WHY: 純黒は口の中として不自然に見えるため、口腔の色に寄せる
 */
export const DEFAULT_MOUTH_COLOR = 0x2b0d10;
/**
 * 口の中の最大の濃さ（0〜1）の仮のデフォルト。実機で決め直す（?mouthOpacity= で上書き）。
 * WHY: 1 未満にして下の映像を少し透かし、口の中の陰影を残す
 */
export const DEFAULT_MOUTH_MAX_OPACITY = 0.85;
const MOUTH_COLOR_PARAM = 'mouthColor';
const MOUTH_OPACITY_PARAM = 'mouthOpacity';
const HEX_COLOR_PATTERN = /^[0-9a-fA-F]{6}$/;

export interface MouthStyle {
  color: number;
  maxOpacity: number;
}

/**
 * URL の ?mouthColor=<RRGGBB>（# なし）と ?mouthOpacity=<0〜1> を解釈する。
 * 不正な値は警告して、そのパラメータだけデフォルトを使う
 */
export function resolveMouthStyle(search: string): MouthStyle {
  const params = new URLSearchParams(search);
  return {
    color: resolveMouthColor(params.get(MOUTH_COLOR_PARAM)),
    maxOpacity: resolveMouthMaxOpacity(params.get(MOUTH_OPACITY_PARAM)),
  };
}

function resolveMouthColor(raw: string | null): number {
  if (raw === null) return DEFAULT_MOUTH_COLOR;
  if (!HEX_COLOR_PATTERN.test(raw)) {
    console.warn(
      `?${MOUTH_COLOR_PARAM}=${raw} は無効です（# なしの 6 桁の 16 進数 RRGGBB）。デフォルトの ${DEFAULT_MOUTH_COLOR.toString(16).padStart(6, '0')} を使います`,
    );
    return DEFAULT_MOUTH_COLOR;
  }
  return parseInt(raw, 16);
}

function resolveMouthMaxOpacity(raw: string | null): number {
  if (raw === null) return DEFAULT_MOUTH_MAX_OPACITY;
  const parsed = raw.trim() === '' ? Number.NaN : Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    console.warn(
      `?${MOUTH_OPACITY_PARAM}=${raw} は無効です（0〜1 の数値）。デフォルトの ${DEFAULT_MOUTH_MAX_OPACITY} を使います`,
    );
    return DEFAULT_MOUTH_MAX_OPACITY;
  }
  return parsed;
}

const TEXTURE_MATERIAL_SLOT = 0;
const MOUTH_MATERIAL_SLOT = 1;

export function createFaceGeometry(): BufferGeometry {
  const { positions, uvs, indices } = canonicalFace;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions.flat()), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs.flat()), 2));

  // WHY: 全三角形をテクスチャで描いたうえに、口の中の三角形だけ黒を重ねる。
  // 黒を重ねるのは、映像を暗くしながらフェードさせるため。口の中をテクスチャ側から外すと、
  // 黒の不透明度が 1 未満の間、後ろにある頭の球が透けて見える。
  const mouthIndices = extractMouthInteriorTriangles(indices).flat();
  geometry.setIndex(new BufferAttribute(Uint32Array.from([...indices, ...mouthIndices]), 1));
  geometry.addGroup(0, indices.length, TEXTURE_MATERIAL_SLOT);
  geometry.addGroup(indices.length, mouthIndices.length, MOUTH_MATERIAL_SLOT);
  return geometry;
}

/**
 * 顔メッシュ。頂点は canonical face のまま cm 単位で、m への変換は FaceAnchor の scale（0.01）に任せる。
 * WHY: ジオメトリ側で縮めると、ランドマーク・UV と同じ座標系でデバッグできなくなる。
 * また本番モデルでは Blender 側が FaceAnchor のスケールで顔の大きさを調整できる（TECH 8.1）。
 *
 * WHY MeshBasicMaterial: 映像には本人側の照明が乗っているため、スタジオのライトを重ねない（TECH 8.2）。
 * WHY DoubleSide: 姿勢の符号違いで裏側が見えたときに、顔が消えず原因を目視で気づけるようにする。
 */
export function createFaceMesh(
  texture?: Texture,
  maxJawDropCm = DEFAULT_MAX_JAW_DROP_CM,
  mouthStyle: MouthStyle = { color: DEFAULT_MOUTH_COLOR, maxOpacity: DEFAULT_MOUTH_MAX_OPACITY },
): FaceMesh {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  // WHY transparent: 不透明度 0〜1 でフェードさせる。0 のときは見えないだけで、口の中は描画対象のまま
  const mouthMaterial = new MeshBasicMaterial({
    color: mouthStyle.color,
    side: DoubleSide,
    transparent: true,
    opacity: 0,
    // WHY: 口の色はテクスチャと同一平面に重なる。深度が同値でちらつく（z-fighting）のを防ぐため手前に寄せる
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new Mesh(createFaceGeometry(), [material, mouthMaterial]);
  mesh.name = 'FaceMesh';

  const setTexture = (next: Texture | null): void => {
    if (next) next.colorSpace = SRGBColorSpace;
    material.map = next;
    material.needsUpdate = true;
  };
  setTexture(texture ?? null);

  const geometry = mesh.geometry;
  const positionAttribute = geometry.getAttribute('position') as BufferAttribute;
  const restPositions = Float32Array.from(positionAttribute.array);
  const jawWeights = computeJawWeights(canonicalFace.positions);
  let jawDropCm = 0;

  const setJawOpen = (value: number): void => {
    const clamped = Math.min(1, Math.max(0, value));
    jawDropCm = clamped * maxJawDropCm;
    mouthMaterial.opacity = computeMouthDarkness(clamped) * mouthStyle.maxOpacity;
    const positions = positionAttribute.array as Float32Array;
    jawWeights.forEach((weight, vertexIndex) => {
      const yOffset = vertexIndex * 3 + 1;
      positions[yOffset] = restPositions[yOffset]! - jawDropCm * weight;
    });
    positionAttribute.needsUpdate = true;
    // WHY: あごが下がると元の境界球から外れうる。frustumCulled で顔が消えないよう作り直す（468 頂点で軽い）
    geometry.computeBoundingSphere();
  };

  return {
    mesh,
    mouthMaterial,
    setTexture,
    setJawOpen,
    getJawDropCm: () => jawDropCm,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      mouthMaterial.dispose();
    },
  };
}

const CHECKER_CELLS = 8;
const TOP_MARKER_ROWS = 2;

/**
 * UV の上下確認用チェッカー。市松の上端（v=1 側）に赤帯、左上セルに緑を入れる。
 * 顔の額側に赤帯が出れば上下が正しい。
 *
 * DataTexture には flipY が効かないので、CanvasTexture（flipY=true）と同じ向きになるよう
 * 「配列の最終行が画像の上端 = v=1」で書く。
 */
export function createCheckerTexture(size = 256): DataTexture {
  const data = new Uint8Array(size * size * 4);
  const cellSize = size / CHECKER_CELLS;
  for (let row = 0; row < size; row++) {
    const imageRow = size - 1 - row; // 画像上端からの行
    for (let col = 0; col < size; col++) {
      const cellRow = Math.floor(imageRow / cellSize);
      const cellCol = Math.floor(col / cellSize);
      let rgb = (cellRow + cellCol) % 2 === 0 ? [235, 235, 235] : [90, 90, 90];
      if (cellRow < TOP_MARKER_ROWS) rgb = [220, 40, 40];
      if (cellRow === 0 && cellCol === 0) rgb = [40, 200, 60];
      const offset = (row * size + col) * 4;
      data.set([...rgb, 255], offset);
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
