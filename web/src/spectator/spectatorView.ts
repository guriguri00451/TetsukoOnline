import type { SeatStatus } from '@tetsuko/shared';

export interface SessionStatus {
  host: SeatStatus;
  guest: SeatStatus;
}

export type SpectatorView =
  { kind: 'waiting'; message: string } | { kind: 'connecting'; message: string } | { kind: 'live' };

export const WAITING_MESSAGE = '待機中';
const CONNECTING_MESSAGE = '番組の映像を受信しています…';

/**
 * 観戦画面に何を出すか。番組中（司会もゲストも paired）かつ映像が届いているときだけ映す。
 * 番組の合間・組の成立前は「待機中」。paired なのに映像がまだ届かない間は別文言にして、止まって見えないようにする
 */
export function describeSpectatorView(
  status: SessionStatus | null,
  hasStream: boolean,
): SpectatorView {
  if (status === null) return { kind: 'waiting', message: WAITING_MESSAGE };
  const isOnAir = status.host === 'paired' && status.guest === 'paired';
  if (!isOnAir) return { kind: 'waiting', message: WAITING_MESSAGE };
  if (!hasStream) return { kind: 'connecting', message: CONNECTING_MESSAGE };
  return { kind: 'live' };
}
