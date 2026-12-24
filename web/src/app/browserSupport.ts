export interface BrowserEnv {
  userAgent: string;
  hasGetUserMedia: boolean;
  hasWebGL: boolean;
  hasPeerConnection: boolean;
}

export type BrowserSupport = { ok: true } | { ok: false; reason: string };

/**
 * UA ではブラウザを弾かず、必要な機能の有無だけを見る（Safari・iOS / iPadOS も、機能がそろえば通す）。
 * UA 判定は iPadOS が Macintosh を名乗る等で壊れやすいので使わない。
 */
export function detectBrowserSupport(env: BrowserEnv): BrowserSupport {
  const missing: string[] = [];
  if (!env.hasGetUserMedia) missing.push('カメラ・マイクの利用');
  if (!env.hasWebGL) missing.push('3D 表示（WebGL）');
  if (!env.hasPeerConnection) missing.push('通話（WebRTC）');
  if (missing.length > 0) {
    return {
      ok: false,
      reason: `このブラウザは ${missing.join('・')} に対応していません。Chrome または Safari の最新版で開いてください。`,
    };
  }
  return { ok: true };
}
