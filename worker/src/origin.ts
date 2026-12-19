// WebSocket の Origin 検証（CSWSH 対策）。
// ブラウザは WebSocket でも Cookie 同様にどのサイトからでも接続できてしまうため、
// 接続元ページの Origin を Worker 側で確認する。

function normalizeOrigin(value: string): string | null {
  try {
    const { origin } = new URL(value);
    // opaque origin（data: など）は "null" になる。許可リストに入れても意味がないので無効扱い
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

/**
 * 許可する Origin か判定する。
 * ワイルドカード（`*`）は意図的にサポートしない。`*.example.com` のような緩い指定は
 * サブドメイン乗っ取りや第三者ホスティングからの接続を許してしまうため、完全一致のみ。
 */
export function isAllowedOrigin(
  origin: string | null,
  requestOrigin: string,
  allowedOriginsCsv: string | undefined,
): boolean {
  // ブラウザの WebSocket は必ず Origin を送る。無い・"null" は非ブラウザか sandbox 経由
  if (origin === null || origin === 'null') return false;
  if (origin === requestOrigin) return true;
  if (!allowedOriginsCsv) return false;

  return allowedOriginsCsv
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
    .some((entry) => normalizeOrigin(entry) === origin);
}
