export type Preference = 'host' | 'guest' | 'either';

export type Waiting = {
  id: string;
  preference: Preference;
  isRecordingOk: boolean;
  enqueuedAtMs: number;
  // スキップ直後の再マッチ防止用。なければ null
  lastPeerId: string | null;
};

export type Pair = { hostId: string; guestId: string };

// 収録不一致・直前の相手との組を許す待ち時間（これを「超えた」ときに解禁。ちょうどは含まない）
export const RELAX_AFTER_MS = 10_000;

const SCORE_HOST_GUEST = 2;
const SCORE_EITHER = 1;
const SCORE_RECORDING_MATCH = 2;

type Candidate = { a: Waiting; b: Waiting; score: number; longestWaitMs: number; pair: Pair };

function isRoleCompatible(a: Waiting, b: Waiting): boolean {
  return !(a.preference !== 'either' && a.preference === b.preference);
}

function scoreOf(a: Waiting, b: Waiting): number {
  let score = 0;
  if (a.preference === 'either' || b.preference === 'either') score += SCORE_EITHER;
  else score += SCORE_HOST_GUEST;
  if (a.isRecordingOk === b.isRecordingOk) score += SCORE_RECORDING_MATCH;
  return score;
}

// 先に待っていた方が司会（同時刻は id 順で決定的にする）
function assignRoles(a: Waiting, b: Waiting): Pair {
  if (a.preference === 'host' || b.preference === 'guest') {
    if (a.preference !== 'either' || b.preference !== 'either')
      return { hostId: a.id, guestId: b.id };
  }
  if (b.preference === 'host' || a.preference === 'guest') return { hostId: b.id, guestId: a.id };
  const aFirst =
    a.enqueuedAtMs < b.enqueuedAtMs || (a.enqueuedAtMs === b.enqueuedAtMs && a.id < b.id);
  return aFirst ? { hostId: a.id, guestId: b.id } : { hostId: b.id, guestId: a.id };
}

function buildCandidate(a: Waiting, b: Waiting, nowMs: number): Candidate | null {
  if (!isRoleCompatible(a, b)) return null;
  const longestWaitMs = Math.max(nowMs - a.enqueuedAtMs, nowMs - b.enqueuedAtMs);
  const isRelaxed = longestWaitMs > RELAX_AFTER_MS;
  if (!isRelaxed) {
    if (a.isRecordingOk !== b.isRecordingOk) return null;
    if (a.lastPeerId === b.id || b.lastPeerId === a.id) return null;
  }
  return { a, b, score: scoreOf(a, b), longestWaitMs, pair: assignRoles(a, b) };
}

export function matchPairs(waiting: readonly Waiting[], nowMs: number): Pair[] {
  const candidates: Candidate[] = [];
  waiting.forEach((a, i) => {
    for (const b of waiting.slice(i + 1)) {
      const candidate = buildCandidate(a, b, nowMs);
      if (candidate) candidates.push(candidate);
    }
  });
  candidates.sort(
    (x, y) =>
      y.score - x.score ||
      y.longestWaitMs - x.longestWaitMs ||
      x.pair.hostId.localeCompare(y.pair.hostId) ||
      x.pair.guestId.localeCompare(y.pair.guestId),
  );

  const used = new Set<string>();
  const pairs: Pair[] = [];
  for (const { a, b, pair } of candidates) {
    if (used.has(a.id) || used.has(b.id)) continue;
    used.add(a.id);
    used.add(b.id);
    pairs.push(pair);
  }
  return pairs;
}
