import { sessionIdSchema, type Role } from '@tetsuko/shared';

export type SessionParam =
  { kind: 'none' } | { kind: 'session'; session: string } | { kind: 'invalid' };

/**
 * URL の `?session=` を読む。指定があるのに不正なときは 'invalid' を返し、ランダムマッチへ
 * フォールバックさせない（指定ミスで知らない人と繋がるのを防ぐため）。
 * `?session=`（空）も指定ミスとして invalid にする。
 */
export function parseSessionParam(search: string): SessionParam {
  const raw = new URLSearchParams(search).get('session');
  if (raw === null) return { kind: 'none' };
  const result = sessionIdSchema.safeParse(raw);
  return result.success ? { kind: 'session', session: result.data } : { kind: 'invalid' };
}

/** `?watch`（値は問わない）が付いていれば観戦者モード。観戦者はカメラもマイクも使わない */
export function isWatchMode(search: string): boolean {
  return new URLSearchParams(search).has('watch');
}

/**
 * `?role=host|guest`。トップの役割選択を飛ばすために使う。
 * 不正な値は無視して null（通常どおり役割を選ばせる）。session と違い、誤りがあっても
 * 知らない人と繋がる心配はないので、エラーにはしない
 */
export function parseRoleParam(search: string): Role | null {
  const raw = new URLSearchParams(search).get('role');
  return raw === 'host' || raw === 'guest' ? raw : null;
}

/** QR コードに載せる参加用 URL。origin は呼び出し側が現在のページから渡す（本番 URL でもそのまま使える） */
export function buildJoinUrl(origin: string, session: string, role: Role): string {
  const url = new URL('/', origin);
  url.searchParams.set('session', session);
  url.searchParams.set('role', role);
  return url.toString();
}
