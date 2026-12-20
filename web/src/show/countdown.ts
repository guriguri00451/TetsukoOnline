import type { MediaKey } from './media';

/**
 * 「番組5秒前」〜「1」を 1 本に収めた声。countdown パートの頭から 1 回だけ流す。
 * 各数字の間隔・無音は素材側で作り込む（コード側で時刻を持たない）
 */
export const COUNTDOWN_VOICE_KEY = 'countdown' satisfies MediaKey;

/** これ以上遅れたら鳴らさない。開発用スキップや接続直後に、途中から声が鳴り出すのを防ぐ */
export const COUNTDOWN_VOICE_LATE_TOLERANCE_MS = 600;

export function shouldPlayCountdownVoice(elapsedMs: number, hasPlayed: boolean): boolean {
  return !hasPlayed && elapsedMs >= 0 && elapsedMs <= COUNTDOWN_VOICE_LATE_TOLERANCE_MS;
}
