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

export const HAND_SPRITE_URL = '/images/cue-hand.png';
/** スプライトシート（横一列）のコマ数 */
export const HAND_FRAME_COUNT = 11;
/** コマ撮り感を出すため、あえて間引く */
export const HAND_FPS = 12;

const HAND_ENTER_MS = 5_000;
const HAND_HOLD_MS = 5_500;
const HAND_SWIPE_MS = 6_300;
const HAND_END_MS = 7_000;
const ENTER_FRAMES = 3;
const HOLD_FRAMES = [3, 4] as const;
const SWIPE_FIRST_FRAME = 5;
const SWIPE_FRAMES = HAND_FRAME_COUNT - SWIPE_FIRST_FRAME;

/**
 * 経過時間 → 手のコマ番号。手が映っていない間は null。
 * 時刻を HAND_FPS の刻みに丸めてから決めるので、描画のフレームレートに関係なくカクカク動く
 */
export function handFrameAt(elapsedMs: number): number | null {
  if (elapsedMs < HAND_ENTER_MS || elapsedMs >= HAND_END_MS) return null;
  const stepMs = 1000 / HAND_FPS;
  const quantizedMs = Math.floor(elapsedMs / stepMs) * stepMs;
  if (quantizedMs < HAND_HOLD_MS) {
    const progress = (quantizedMs - HAND_ENTER_MS) / (HAND_HOLD_MS - HAND_ENTER_MS);
    return Math.min(ENTER_FRAMES - 1, Math.floor(Math.max(0, progress) * ENTER_FRAMES));
  }
  if (quantizedMs < HAND_SWIPE_MS) {
    // キューで止めつつ、コマ撮りらしく親指を立てた 2 コマを行き来して微かに揺らす（親指を折るコマは振り抜き側）
    const stepIndex = Math.round((quantizedMs - HAND_HOLD_MS) / stepMs);
    return HOLD_FRAMES[stepIndex % HOLD_FRAMES.length] ?? HOLD_FRAMES[0];
  }
  const progress = (quantizedMs - HAND_SWIPE_MS) / (HAND_END_MS - HAND_SWIPE_MS);
  return SWIPE_FIRST_FRAME + Math.min(SWIPE_FRAMES - 1, Math.floor(progress * SWIPE_FRAMES));
}
