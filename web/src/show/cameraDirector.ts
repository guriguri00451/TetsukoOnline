import type { CameraCut, CameraMove } from '@tetsuko/shared';

export type { CameraCut, CameraMove };

/** カットと、その上での動き。Director は両方を決める */
export interface CameraShot {
  cut: CameraCut;
  move: CameraMove;
}

// しきい値はすべて仮値。テストプレイで調整する（TECH 6.2）。
/** これ未満の RMS は「黙っている」とみなす。 */
export const SILENCE_LEVEL = 0.02;
/** 一方が他方のこの倍数以上なら「優勢」。未満なら同程度。 */
export const DOMINANCE_RATIO = 2;
/** 同じ判定がこの時間続いて初めてカットを変える。短い相づち・咳での切り替えを防ぐ。 */
export const SUSTAIN_MS = 800;
/** 1 カットの最低保持時間。チカチカ防止。 */
export const MIN_CUT_HOLD_MS = 3000;

export interface CameraLevels {
  hostLevel: number;
  guestLevel: number;
  nowMs: number;
}

function judgeTarget(hostLevel: number, guestLevel: number): CameraCut {
  const isHostSpeaking = hostLevel >= SILENCE_LEVEL;
  const isGuestSpeaking = guestLevel >= SILENCE_LEVEL;
  if (isHostSpeaking && hostLevel >= guestLevel * DOMINANCE_RATIO) return 'host';
  if (isGuestSpeaking && guestLevel >= hostLevel * DOMINANCE_RATIO) return 'guest';
  // 両方無音、または同程度に話している
  return 'wide';
}

function moveFor(cut: CameraCut, candidate: CameraCut): CameraMove {
  if (cut !== 'wide') return 'dolly-in';
  // wide 中に話者が優勢になったら、切り替わる前から話者の方へゆっくり振り始める
  if (candidate === 'host') return 'pan-host';
  if (candidate === 'guest') return 'pan-guest';
  return 'handheld';
}

/**
 * 音量から次のショット（カット＋動き）を決める純粋なステートマシン。時刻は nowMs のみを使う。
 * カットの切り替え条件（SUSTAIN_MS / MIN_CUT_HOLD_MS）は動きの有無に影響されない。
 */
export class CameraDirector {
  private currentCut: CameraCut = 'wide';
  private currentMove: CameraMove = 'handheld';
  private candidate: CameraCut = 'wide';
  private candidateSinceMs: number | null = null;
  /** 初期の wide は保持時間の対象外にするため null。 */
  private lastCutAtMs: number | null = null;

  /** カットか動きが変わるときだけ新しいショットを返す。変わらなければ null。 */
  update({ hostLevel, guestLevel, nowMs }: CameraLevels): CameraShot | null {
    const target = judgeTarget(hostLevel, guestLevel);
    if (target !== this.candidate || this.candidateSinceMs === null) {
      this.candidate = target;
      this.candidateSinceMs = nowMs;
    }

    if (this.shouldCut(target, nowMs, this.candidateSinceMs)) {
      this.currentCut = target;
      this.lastCutAtMs = nowMs;
      this.currentMove = moveFor(target, target);
      return { cut: target, move: this.currentMove };
    }

    const move = moveFor(this.currentCut, target);
    if (move === this.currentMove) return null;
    this.currentMove = move;
    return { cut: this.currentCut, move };
  }

  private shouldCut(target: CameraCut, nowMs: number, candidateSinceMs: number): boolean {
    if (target === this.currentCut) return false;
    if (nowMs - candidateSinceMs < SUSTAIN_MS) return false;
    return this.lastCutAtMs === null || nowMs - this.lastCutAtMs >= MIN_CUT_HOLD_MS;
  }
}
