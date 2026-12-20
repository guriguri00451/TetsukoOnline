export type CameraCut = 'wide' | 'host' | 'guest';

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
  /**
   * true の間は判定も状態更新もせず null を返す。OP のカメラパスが優先される間に音量で
   * 候補やカット履歴が進むと、OP 明けに保持時間の判定が狂うため。省略時は有効
   */
  isSuspended?: boolean;
}

function judgeTarget(hostLevel: number, guestLevel: number): CameraCut {
  const isHostSpeaking = hostLevel >= SILENCE_LEVEL;
  const isGuestSpeaking = guestLevel >= SILENCE_LEVEL;
  if (isHostSpeaking && hostLevel >= guestLevel * DOMINANCE_RATIO) return 'host';
  if (isGuestSpeaking && guestLevel >= hostLevel * DOMINANCE_RATIO) return 'guest';
  // 両方無音、または同程度に話している
  return 'wide';
}

/** 音量から次のカットを決める純粋なステートマシン。時刻は nowMs のみを使う。 */
export class CameraDirector {
  private currentCut: CameraCut = 'wide';
  private candidate: CameraCut = 'wide';
  private candidateSinceMs: number | null = null;
  /** 初期の wide は保持時間の対象外にするため null。 */
  private lastCutAtMs: number | null = null;

  /**
   * 画面のカットが director の判断以外（OP のカメラパス終了後の固定カット切り替えなど）で
   * 変わったときに、内部の現在カットをそろえる。そろえないと、画面は guest なのに内部は wide のままで、
   * 両者無音（＝判定が wide）でも「変化なし」と扱われて寄りが続いてしまう。
   * 切り替え直後に戻らないよう、保持時間はここから数える
   */
  syncCut(cut: CameraCut, nowMs: number): void {
    this.currentCut = cut;
    this.candidate = cut;
    this.candidateSinceMs = nowMs;
    this.lastCutAtMs = nowMs;
  }

  /** カットが変わるときだけ新しいカットを返す。変わらなければ null。 */
  update({ hostLevel, guestLevel, nowMs, isSuspended = false }: CameraLevels): CameraCut | null {
    if (isSuspended) return null;
    const target = judgeTarget(hostLevel, guestLevel);
    if (target !== this.candidate || this.candidateSinceMs === null) {
      this.candidate = target;
      this.candidateSinceMs = nowMs;
    }

    if (target === this.currentCut) return null;
    if (nowMs - this.candidateSinceMs < SUSTAIN_MS) return null;
    if (this.lastCutAtMs !== null && nowMs - this.lastCutAtMs < MIN_CUT_HOLD_MS) return null;

    this.currentCut = target;
    this.lastCutAtMs = nowMs;
    return target;
  }
}
