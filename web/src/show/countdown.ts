import type { MediaKey } from './media';

export type CountdownVoiceKey = Extract<MediaKey, `countdown${string}`>;

export interface CountdownVoice {
  key: CountdownVoiceKey;
  atMs: number;
}

/**
 * 声を鳴らす時刻（countdown パート開始からの経過）。TTS の出力は前後の無音がまちまちなので、
 * 1 本に並べず、ファイルを分けてここで時刻を決める
 */
export const COUNTDOWN_VOICES: readonly CountdownVoice[] = [
  { key: 'countdown5sec', atMs: 0 },
  { key: 'countdown4', atMs: 1_000 },
  { key: 'countdown3', atMs: 2_000 },
  { key: 'countdown2', atMs: 3_000 },
  { key: 'countdown1', atMs: 4_000 },
];

/** これ以上遅れた声は鳴らさない。開発用スキップや接続直後に、過ぎた秒読みが遅れて鳴るのを防ぐ */
export const COUNTDOWN_VOICE_LATE_TOLERANCE_MS = 600;

/** 鳴らす時刻に達していて、まだ鳴らしておらず、遅れすぎてもいない声 */
export function dueCountdownVoices(
  elapsedMs: number,
  played: ReadonlySet<CountdownVoiceKey>,
): CountdownVoiceKey[] {
  return COUNTDOWN_VOICES.filter(
    (voice) =>
      !played.has(voice.key) &&
      elapsedMs >= voice.atMs &&
      elapsedMs - voice.atMs <= COUNTDOWN_VOICE_LATE_TOLERANCE_MS,
  ).map((voice) => voice.key);
}

/** 経過時間に対して「もう過ぎた」声。遅れすぎて鳴らさなかったものも既読にするのに使う */
export function passedCountdownVoices(elapsedMs: number): CountdownVoiceKey[] {
  return COUNTDOWN_VOICES.filter((voice) => elapsedMs >= voice.atMs).map((voice) => voice.key);
}

export const HAND_SPRITE_URL = '/images/cue-hand.png';
/** スプライトシート（横一列）のコマ数 */
export const HAND_FRAME_COUNT = 10;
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
    // キューで止めつつ、コマ撮りらしく 2 コマを行き来して微かに揺らす
    const stepIndex = Math.round((quantizedMs - HAND_HOLD_MS) / stepMs);
    return HOLD_FRAMES[stepIndex % HOLD_FRAMES.length] ?? HOLD_FRAMES[0];
  }
  const progress = (quantizedMs - HAND_SWIPE_MS) / (HAND_END_MS - HAND_SWIPE_MS);
  return SWIPE_FIRST_FRAME + Math.min(SWIPE_FRAMES - 1, Math.floor(progress * SWIPE_FRAMES));
}
