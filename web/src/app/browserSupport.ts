export interface BrowserEnv {
  userAgent: string;
  maxTouchPoints: number;
  hasGetUserMedia: boolean;
  hasWebGL: boolean;
  hasPeerConnection: boolean;
}

export type BrowserSupport = { ok: true } | { ok: false; reason: string };

/** iPadOS 13 以降は UA が Macintosh を名乗るので、タッチ点数で本物の Mac と見分ける */
function isIos(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

/**
 * UA で Chrome かどうかは見ない（Edge など Chromium 系や、機能のそろった Firefox も通す）。
 * 見るのは iOS / iPadOS（全ブラウザが WebKit で、この番組の通信・録画が安定しない）と、必要な機能の有無だけ。
 */
export function detectBrowserSupport(env: BrowserEnv): BrowserSupport {
  if (isIos(env.userAgent, env.maxTouchPoints)) {
    return {
      ok: false,
      reason: 'iPhone・iPad には対応していません。PC または Android の Chrome で開いてください。',
    };
  }
  const missing: string[] = [];
  if (!env.hasGetUserMedia) missing.push('カメラ・マイクの利用');
  if (!env.hasWebGL) missing.push('3D 表示（WebGL）');
  if (!env.hasPeerConnection) missing.push('通話（WebRTC）');
  if (missing.length > 0) {
    return {
      ok: false,
      reason: `このブラウザは ${missing.join('・')} に対応していません。PC または Android の Chrome で開いてください。`,
    };
  }
  return { ok: true };
}
