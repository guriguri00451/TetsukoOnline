import { Quaternion, Vector3 } from 'three';
import type { PeerMessage } from '@tetsuko/shared';
import type { ExpressionWeights } from '../face/expression';
import { LOST_EXPRESSION } from './expression';
import { createLostTarget, type HeadTarget } from './headTarget';

export type PoseMessage = Extract<PeerMessage, { type: 'pose' }>;

/** 送信頻度の上限（Hz）。DataChannel と受信側の補間に十分で、帯域も食わない */
export const MAX_POSE_SEND_HZ = 30;
export const MIN_POSE_SEND_INTERVAL_MS = 1000 / MAX_POSE_SEND_HZ;

/** 受信側の姿勢遅延のデフォルト（ms）。映像の jitter buffer 分に合わせる（TECH 4 章）。実測で調整する */
export const DEFAULT_POSE_DELAY_MS = 100;
/** `?poseDelay=` で指定できる上限（ms）。これを超える値は設定ミスとみなす */
export const MAX_POSE_DELAY_MS = 1000;

export interface PoseSample {
  target: HeadTarget;
  expression: ExpressionWeights;
}

export function encodePose(
  target: HeadTarget,
  expression: ExpressionWeights,
  nowMs: number,
): PoseMessage {
  const { neck, head, translation } = target;
  return {
    type: 'pose',
    neck: [neck.x, neck.y, neck.z, neck.w],
    head: [head.x, head.y, head.z, head.w],
    translation: [translation.x, translation.y, translation.z],
    jawOpen: expression.jawOpen,
    mouthPucker: expression.mouthPucker,
    mouthSmile: expression.mouthSmile,
    sentAt: nowMs,
  };
}

export function decodePose(message: PoseMessage): PoseSample {
  const [nx, ny, nz, nw] = message.neck;
  const [hx, hy, hz, hw] = message.head;
  const [tx, ty, tz] = message.translation;
  return {
    target: {
      neck: new Quaternion(nx, ny, nz, nw),
      head: new Quaternion(hx, hy, hz, hw),
      translation: new Vector3(tx, ty, tz),
    },
    expression: {
      jawOpen: message.jawOpen,
      mouthPucker: message.mouthPucker,
      mouthSmile: message.mouthSmile,
    },
  };
}

/** 初回（lastSentMs が null）は必ず送る。ちょうど間隔が空いたら送る */
export function shouldSendPose(lastSentMs: number | null, nowMs: number): boolean {
  if (lastSentMs === null) return true;
  return nowMs - lastSentMs >= MIN_POSE_SEND_INTERVAL_MS;
}

/** `face:lost` 受信時の目標。rest 姿勢・表情 0 に戻せば、補間で正面へ戻る */
export function createLostPoseSample(): PoseSample {
  return { target: createLostTarget(), expression: { ...LOST_EXPRESSION } };
}

/**
 * `?poseDelay=<ms>` の値を解析する。未指定ならデフォルト、不正値は warn してデフォルト。
 * @param raw URLSearchParams.get の結果（未指定は null）
 */
export function parsePoseDelay(raw: string | null): number {
  if (raw === null) return DEFAULT_POSE_DELAY_MS;
  // Number('') は 0 になってしまうので、空文字は不正として弾く
  const value = raw.trim() === '' ? Number.NaN : Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > MAX_POSE_DELAY_MS) {
    console.warn(
      `poseDelay="${raw}" is invalid (expected 0-${MAX_POSE_DELAY_MS} ms); using ${DEFAULT_POSE_DELAY_MS} ms`,
    );
    return DEFAULT_POSE_DELAY_MS;
  }
  return value;
}

interface TimedSample {
  sample: PoseSample;
  receivedAtMs: number;
}

/**
 * 受け取った姿勢を固定時間遅らせて取り出す。
 * WHY: 映像は jitter buffer の分だけ DataChannel より遅れて届くので、姿勢側を遅らせて口・首と顔の向きを揃える。
 * 時刻は引数で受け取る（テストで制御するため、内部では時計を読まない）。
 */
export class PoseDelayBuffer {
  private samples: TimedSample[] = [];

  constructor(private readonly delayMs: number = DEFAULT_POSE_DELAY_MS) {}

  push(sample: PoseSample, receivedAtMs: number): void {
    this.samples.push({ sample, receivedAtMs });
  }

  /**
   * nowMs - delayMs 以前に届いた中で最新の姿勢を返す。無ければ null。
   * 返した姿勢より古いものは捨てる（以後の take でも新しい方しか使われないため、メモリが増え続けない）。
   */
  take(nowMs: number): PoseSample | null {
    const threshold = nowMs - this.delayMs;
    let latestIndex = -1;
    while (latestIndex + 1 < this.samples.length) {
      const next = this.samples[latestIndex + 1];
      if (next === undefined || next.receivedAtMs > threshold) break;
      latestIndex += 1;
    }
    const latest = this.samples[latestIndex];
    if (latest === undefined) return null;
    this.samples.splice(0, latestIndex);
    return latest.sample;
  }
}
