import { sessionIdSchema } from '@tetsuko/shared';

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
