import { AnimationAction, AnimationClip, AnimationMixer, LoopOnce, LoopRepeat } from 'three';
import type { Object3D } from 'three';

export const GUEST_CLIP_NAMES = ['Walk', 'SitDown', 'Seated'] as const;
export type GuestClipName = (typeof GUEST_CLIP_NAMES)[number];

/** SitDown だけは 1 回で終端に止める。Walk と Seated は繰り返す */
const ONE_SHOT_CLIPS: ReadonlySet<string> = new Set<GuestClipName>(['SitDown']);

/** リグの無い仮パーツで歩きを表す上下の揺れ（m・周期 s） */
const FALLBACK_BOB_AMPLITUDE = 0.02;
const FALLBACK_BOB_PERIOD_SEC = 0.5;

export interface GuestAnimator {
  /** true ならリグ＋クリップで動く。false は仮パーツの簡易表現 */
  readonly isRigged: boolean;
  /**
   * クリップ名と経過時間（秒）から姿勢を決める。前回の状態に依存しない（update(delta) は使わない）。
   * 仮パーツのときは avatar.position.y に上下の揺れを書く（x・z は呼び出し側のもの）。
   */
  setTime(clipName: GuestClipName, timeSec: number): void;
}

/** Walk のときだけ揺れる。座り系は静止 */
export function fallbackBobOffset(clipName: GuestClipName, timeSec: number): number {
  if (clipName !== 'Walk') return 0;
  return Math.abs(Math.sin((Math.PI * timeSec) / FALLBACK_BOB_PERIOD_SEC)) * FALLBACK_BOB_AMPLITUDE;
}

export function createFallbackAnimator(avatar: Object3D): GuestAnimator {
  return {
    isRigged: false,
    setTime(clipName, timeSec) {
      avatar.position.y = fallbackBobOffset(clipName, timeSec);
    },
  };
}

/** SkeletonUtils.clone 済みの avatar に対して作る。clips は約束の 3 つが揃っている前提（検証済み） */
export function createRiggedAnimator(
  avatar: Object3D,
  clips: readonly AnimationClip[],
): GuestAnimator {
  const mixer = new AnimationMixer(avatar);
  const actions = new Map<string, AnimationAction>();
  for (const name of GUEST_CLIP_NAMES) {
    const clip = clips.find((candidate) => candidate.name === name);
    if (clip === undefined) throw new Error(`ゲストのクリップが無い: ${name}`);
    const action = mixer.clipAction(clip);
    const isOneShot = ONE_SHOT_CLIPS.has(name);
    action.setLoop(isOneShot ? LoopOnce : LoopRepeat, Infinity);
    action.clampWhenFinished = isOneShot;
    action.play();
    actions.set(name, action);
  }

  return {
    isRigged: true,
    setTime(clipName, timeSec) {
      for (const [name, action] of actions) {
        // 終端で止めた LoopOnce は paused になり、次の setTime で時刻が動かなくなるので毎回戻す
        action.reset();
        action.setEffectiveWeight(name === clipName ? 1 : 0);
      }
      mixer.setTime(Math.max(0, timeSec));
    },
  };
}
