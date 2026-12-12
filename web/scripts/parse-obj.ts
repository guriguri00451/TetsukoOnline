export interface ParsedFaceModel {
  positions: number[][];
  uvs: number[][];
  indices: number[];
}

/**
 * Wavefront obj（`v` / `vt` / `f v/vt` のみ対応）を頂点単位のデータに変換する純粋関数。
 *
 * obj は頂点と UV のインデックスが別系列になりうる。Face Landmarker の出力 i 番目 = 頂点 i 番目
 * という対応を保つため、面の各コーナー (v, vt) から「頂点 v の UV は vt」と割り当てる。
 * 同じ頂点に異なる UV が割り当てられると頂点単位に揃えられないのでエラーにする。
 */
export function parseObj(text: string): ParsedFaceModel {
  const positions: number[][] = [];
  const rawUvs: number[][] = [];
  const faces: string[][] = [];

  for (const line of text.split(/\r?\n/)) {
    const [kind, ...fields] = line.trim().split(/\s+/);
    if (kind === 'v') positions.push(fields.slice(0, 3).map(Number));
    else if (kind === 'vt') rawUvs.push(fields.slice(0, 2).map(Number));
    else if (kind === 'f') faces.push(fields);
  }

  const uvs: (number[] | undefined)[] = new Array<number[] | undefined>(positions.length);
  const indices: number[] = [];

  for (const face of faces) {
    if (face.length !== 3) {
      throw new Error(`三角形以外の面は未対応: "f ${face.join(' ')}"`);
    }
    for (const corner of face) {
      const [vertexRef, uvRef] = corner.split('/');
      const vertexIndex = Number(vertexRef) - 1;
      const uvIndex = Number(uvRef) - 1;
      if (!(vertexIndex >= 0 && vertexIndex < positions.length)) {
        throw new Error(`頂点インデックスが範囲外: "${corner}"`);
      }
      const uv = rawUvs[uvIndex];
      if (uv === undefined) {
        throw new Error(`UV インデックスが範囲外または欠落: "${corner}"`);
      }
      const assigned = uvs[vertexIndex];
      if (assigned !== undefined && (assigned[0] !== uv[0] || assigned[1] !== uv[1])) {
        throw new Error(`頂点 ${vertexIndex} に複数の UV が割り当てられている`);
      }
      uvs[vertexIndex] = uv;
      indices.push(vertexIndex);
    }
  }

  const missing = uvs.findIndex((uv) => uv === undefined);
  if (missing !== -1) {
    throw new Error(`頂点 ${missing} に UV が割り当てられていない`);
  }

  return { positions, uvs: uvs as number[][], indices };
}
