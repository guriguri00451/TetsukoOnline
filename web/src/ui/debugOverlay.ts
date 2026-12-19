import type { FaceStatus } from '../app/headTarget';

const MILLIS_PER_SECOND = 1000;
const FPS_WINDOW_MS = 1000;

/** 一定時間ごとに fps を更新する。時刻は呼び出し側から渡す（テストで固定できるように） */
export class FpsCounter {
  private frameCount = 0;
  private windowStartMs: number | null = null;
  private currentFps = 0;

  tick(nowMs: number): void {
    if (this.windowStartMs === null) this.windowStartMs = nowMs;
    this.frameCount++;
    const elapsedMs = nowMs - this.windowStartMs;
    if (elapsedMs >= FPS_WINDOW_MS) {
      this.currentFps = (this.frameCount * MILLIS_PER_SECOND) / elapsedMs;
      this.frameCount = 0;
      this.windowStartMs = nowMs;
    }
  }

  get fps(): number {
    return this.currentFps;
  }
}

export interface CallDebugInfo {
  /** 待機中 / 通話中（停止後は待機扱いで表示する） */
  isInCall: boolean;
  role: 'host' | 'guest' | null;
  connectionState: string;
  roundTripTimeMs: number | null;
  jitterBufferDelayMs: number | null;
}

/** getStats() の 1 件分。必要なフィールドだけ unknown で受け、検証してから使う */
export type StatsEntry = { type: string } & Record<string, unknown>;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * getStats() の結果から RTT と映像の jitter buffer 遅延（ms）を取り出す。
 * jitterBufferDelay は累積秒なので、emitted count で割って 1 フレームあたりにする。
 * 取れない間（接続前など）は null。
 */
export function extractCallStats(entries: readonly StatsEntry[]): {
  roundTripTimeMs: number | null;
  jitterBufferDelayMs: number | null;
} {
  const pairs = entries.filter((entry) => entry.type === 'candidate-pair');
  const pair =
    pairs.find((entry) => entry.nominated === true && entry.state === 'succeeded') ??
    pairs.find((entry) => entry.state === 'succeeded');
  const rtt = pair?.currentRoundTripTime;

  const inbound = entries.find(
    (entry) => entry.type === 'inbound-rtp' && (entry.kind ?? entry.mediaType) === 'video',
  );
  const delay = inbound?.jitterBufferDelay;
  const emitted = inbound?.jitterBufferEmittedCount;
  const hasJitter = isNumber(delay) && isNumber(emitted) && emitted > 0;

  return {
    roundTripTimeMs: isNumber(rtt) ? rtt * MILLIS_PER_SECOND : null,
    jitterBufferDelayMs: hasJitter ? (delay / emitted) * MILLIS_PER_SECOND : null,
  };
}

function formatMillis(value: number | null): string {
  return value === null ? '-' : `${value.toFixed(0)}ms`;
}

export function formatCallDebugText(info: CallDebugInfo): string {
  return [
    `state: ${info.isInCall ? '通話中' : '待機中'}`,
    `role: ${info.role ?? '-'}  conn: ${info.connectionState}`,
    `rtt: ${formatMillis(info.roundTripTimeMs)}  jitterBuffer: ${formatMillis(info.jitterBufferDelayMs)}`,
  ].join('\n');
}

export interface DebugInfo {
  inferenceFps: number;
  renderFps: number;
  yawDeg: number | null;
  pitchDeg: number | null;
  jawOpen: number;
  mouthPucker: number;
  mouthSmile: number;
  jawDropCm: number;
  status: FaceStatus;
  isMirrored: boolean;
  /** 待機・通話中だけ入る。無ければ M0 と同じ表示 */
  call?: CallDebugInfo;
  /** 番組の進行中だけ入る */
  show?: { segmentLabel: string; cut: string };
  /** 待機・通話中だけ入る。同意の段階と録画中か */
  record?: { consentStage: string; isRecording: boolean };
}

const STATUS_LABELS: Record<FaceStatus, string> = {
  TRACKING: 'TRACKING',
  LOST: 'LOST',
  SKIPPED: 'SKIPPED(横向きすぎ)',
};

function formatAngle(value: number | null): string {
  return value === null ? '-' : `${value.toFixed(1)}°`;
}

export function formatDebugText(info: DebugInfo): string {
  const lines = [
    `inference fps: ${info.inferenceFps.toFixed(1)}`,
    `render fps: ${info.renderFps.toFixed(1)}`,
    `yaw: ${formatAngle(info.yawDeg)}  pitch: ${formatAngle(info.pitchDeg)}`,
    `jawOpen: ${info.jawOpen.toFixed(2)}  jawDrop: ${info.jawDropCm.toFixed(2)}cm`,
    `pucker: ${info.mouthPucker.toFixed(2)}  smile: ${info.mouthSmile.toFixed(2)}`,
    `face: ${STATUS_LABELS[info.status]}`,
    `mirror: ${info.isMirrored ? 'ON' : 'OFF'} (M)`,
  ];
  if (info.call) lines.push(formatCallDebugText(info.call));
  if (info.show) lines.push(`show: ${info.show.segmentLabel}  cut: ${info.show.cut}`);
  if (info.record) {
    const recording = info.record.isRecording ? 'ON' : 'OFF';
    lines.push(`rec: consent=${info.record.consentStage}  recording=${recording}`);
  }
  return lines.join('\n');
}

/** 開発時、または本番でも URL に `?debug=1` を付けたときだけデバッグ表示を出す */
export function shouldShowDebug(isDev: boolean, search: string): boolean {
  return isDev || new URLSearchParams(search).get('debug') === '1';
}
