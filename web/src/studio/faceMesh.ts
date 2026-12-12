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

export interface FaceMesh {
  mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  setTexture(texture: Texture | null): void;
  dispose(): void;
}

export function createFaceGeometry(): BufferGeometry {
  const { positions, uvs, indices } = canonicalFace;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions.flat()), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs.flat()), 2));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(indices), 1));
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
export function createFaceMesh(texture?: Texture): FaceMesh {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const mesh = new Mesh(createFaceGeometry(), material);
  mesh.name = 'FaceMesh';

  const setTexture = (next: Texture | null): void => {
    if (next) next.colorSpace = SRGBColorSpace;
    material.map = next;
    material.needsUpdate = true;
  };
  setTexture(texture ?? null);

  return {
    mesh,
    setTexture,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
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
