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
  return [
    `inference fps: ${info.inferenceFps.toFixed(1)}`,
    `render fps: ${info.renderFps.toFixed(1)}`,
    `yaw: ${formatAngle(info.yawDeg)}  pitch: ${formatAngle(info.pitchDeg)}`,
    `jawOpen: ${info.jawOpen.toFixed(2)}  jawDrop: ${info.jawDropCm.toFixed(2)}cm`,
    `pucker: ${info.mouthPucker.toFixed(2)}  smile: ${info.mouthSmile.toFixed(2)}`,
    `face: ${STATUS_LABELS[info.status]}`,
    `mirror: ${info.isMirrored ? 'ON' : 'OFF'} (M)`,
  ].join('\n');
}
