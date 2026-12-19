import type { Group } from 'three';

const GLB_MAGIC = 'glTF';
const HTTP_NOT_FOUND = 404;

export type GlbFetch = (url: string) => Promise<Response>;
export type GlbParser = (bytes: ArrayBuffer) => Promise<{ scene: Group }>;

/** SPA フォールバックは無いファイルにも index.html を 200 で返すので、先頭 4 バイトで glb か判定する */
export function isGlb(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < GLB_MAGIC.length) return false;
  const head = new Uint8Array(bytes, 0, GLB_MAGIC.length);
  return String.fromCharCode(...head) === GLB_MAGIC;
}

/**
 * glb を取得して parse する共通処理。ファイルが無い（404・glb ではない）ときは null。
 * あるのに取得・parse に失敗したときは、差し替えの失敗に気づけるよう例外で止める。
 * @param fallbackNote 「無いので〇〇を使います」の〇〇部分（ログ用）
 */
export async function loadOptionalGlb(
  url: string,
  fetchFn: GlbFetch,
  parse: GlbParser,
  fallbackNote: string,
): Promise<Group | null> {
  const response = await fetchFn(url);
  if (response.status === HTTP_NOT_FOUND) {
    console.info(`${url} が無いので${fallbackNote}`);
    return null;
  }
  if (!response.ok) {
    throw new Error(`${url} の取得に失敗した（HTTP ${response.status}）`);
  }
  const bytes = await response.arrayBuffer();
  if (!isGlb(bytes)) {
    console.info(`${url} が glb ではない（ファイルが無い）ので${fallbackNote}`);
    return null;
  }
  try {
    return (await parse(bytes)).scene;
  } catch (cause) {
    throw new Error(`${url} を glb として読めない: ${describeCause(cause)}`, { cause });
  }
}

/** 読み込み後の検証失敗を、同じ書式の例外にする */
export function validateLoadedGlb(url: string, reason: string, validate: () => void): void {
  try {
    validate();
  } catch (cause) {
    throw new Error(`${url} ${reason}: ${describeCause(cause)}`, { cause });
  }
}

function describeCause(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
