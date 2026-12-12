/**
 * canonical face model（MediaPipe, 468 頂点）を型付きで公開する。
 *
 * Face Landmarker の出力 i 番目 = 頂点 i 番目 という対応に依存するため、`uvs` は頂点単位に揃えてある
 * （頂点 i の UV は uvs[i] の 1 つだけ）。obj の `f v/vt` は頂点と UV のインデックスが別系列に
 * なりうるので、変換時（scripts/parse-obj.ts）に面のコーナーから「頂点 v の UV = vt」と割り当て、
 * 同じ頂点に異なる UV が付く場合は変換を失敗させている。これにより、ランドマーク配列と UV 配列を
 * 同じ添字で扱え、indices も 1 系列で済む。
 */
import canonicalFaceJson from './canonical-face.json';

export interface CanonicalFace {
  /** 頂点座標 [x, y, z]（canonical 空間, 468 個） */
  readonly positions: readonly (readonly [number, number, number])[];
  /** 頂点ごとの UV [u, v]（468 個, 各 [0,1]） */
  readonly uvs: readonly (readonly [number, number])[];
  /** 三角形の頂点インデックス（3 つで 1 三角形） */
  readonly indices: readonly number[];
}

// JSON は number[][] と推論され tuple 型へ直接キャストできない。形状は canonicalFace.test.ts で検証する。
export const canonicalFace = canonicalFaceJson as unknown as CanonicalFace;
