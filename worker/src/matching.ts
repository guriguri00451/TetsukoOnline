export type Role = 'host' | 'guest';

export type Waiting = {
  id: string;
  role: Role;
  enqueuedAtMs: number;
  // スキップ直後の再マッチ防止用。なければ null
  lastPeerId: string | null;
  // URL で指定されたセッション。null はランダムマッチ
  session: string | null;
};

export type Pair = { hostId: string; guestId: string };

// 直前の相手との組を許す待ち時間（これを「超えた」ときに解禁。ちょうどは含まない）
export const RELAX_AFTER_MS = 10_000;

// 同時刻は id 順にして結果を決定的にする（テストと再現性のため）
function byArrival(a: Waiting, b: Waiting): number {
  return a.enqueuedAtMs - b.enqueuedAtMs || a.id.localeCompare(b.id);
}

function canPair(host: Waiting, guest: Waiting, nowMs: number): boolean {
  // セッションは 2 人しかいないので直前の相手の除外は適用しない（番組のあとすぐ同じ 2 人に戻る）
  if (host.session !== null) return true;
  const isRecentPeer = host.lastPeerId === guest.id || guest.lastPeerId === host.id;
  if (!isRecentPeer) return true;
  const longestWaitMs = Math.max(nowMs - host.enqueuedAtMs, nowMs - guest.enqueuedAtMs);
  return longestWaitMs > RELAX_AFTER_MS;
}

/**
 * 司会 × ゲストだけを先着順で組む。役割は本人が選んだものから変えないので、
 * 相手の役割の人がいなければ待ち続ける。セッション指定の人は同じセッションの中だけで組み、
 * ランダムマッチの待機とも別セッションとも混ぜない。
 */
export function matchPairs(waiting: readonly Waiting[], nowMs: number): Pair[] {
  const groups = new Map<string | null, Waiting[]>();
  for (const entry of waiting) {
    groups.set(entry.session, [...(groups.get(entry.session) ?? []), entry]);
  }
  return [...groups.values()].flatMap((group) => matchWithinGroup(group, nowMs));
}

function matchWithinGroup(waiting: readonly Waiting[], nowMs: number): Pair[] {
  const hosts = waiting.filter((w) => w.role === 'host').sort(byArrival);
  const guests = waiting.filter((w) => w.role === 'guest').sort(byArrival);
  const usedGuestIds = new Set<string>();
  const pairs: Pair[] = [];
  for (const host of hosts) {
    const guest = guests.find((g) => !usedGuestIds.has(g.id) && canPair(host, g, nowMs));
    if (guest === undefined) continue;
    usedGuestIds.add(guest.id);
    pairs.push({ hostId: host.id, guestId: guest.id });
  }
  return pairs;
}
