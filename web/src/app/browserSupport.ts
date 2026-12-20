export interface BrowserEnv {
  userAgent: string;
  hasGetUserMedia: boolean;
  hasWebGL: boolean;
  hasPeerConnection: boolean;
}

export type BrowserSupport = { ok: true } | { ok: false; reason: string };

/**
 * Safari 判定。Chrome / Firefox / Edge などは互換のため UA に "Safari/" を含めるので、
 * それらの固有トークンが無いものだけを Safari とみなす。
 * iOS 版 Chrome 等（CriOS / FxiOS / EdgiOS）は通す。
 */
function isSafari(userAgent: string): boolean {
  if (!/Safari\//.test(userAgent)) return false;
  return !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|Edg|OPR|OPiOS|SamsungBrowser|Android/.test(userAgent);
}

/**
 * UA で Chrome かどうかは見ない（Edge など Chromium 系や、機能のそろった Firefox も通す）。
 * 見るのは Safari（この番組の通信・録画が安定しない）と、必要な機能の有無だけ。
 * iPhone でも Chrome など Safari 以外なら弾かない。
 */
export function detectBrowserSupport(env: BrowserEnv): BrowserSupport {
  if (isSafari(env.userAgent)) {
    return {
      ok: false,
      reason: 'Safari には対応していません。Chrome で開いてください。',
    };
  }
  const missing: string[] = [];
  if (!env.hasGetUserMedia) missing.push('カメラ・マイクの利用');
  if (!env.hasWebGL) missing.push('3D 表示（WebGL）');
  if (!env.hasPeerConnection) missing.push('通話（WebRTC）');
  if (missing.length > 0) {
    return {
      ok: false,
      reason: `このブラウザは ${missing.join('・')} に対応していません。Chrome で開いてください。`,
    };
  }
  return { ok: true };
}
