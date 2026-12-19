import { describe, expect, it } from 'vitest';
import { detectBrowserSupport, type BrowserEnv } from './browserSupport';

const UA = {
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1',
  ipadOs:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  pcChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
  firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
};

const env = (overrides: Partial<BrowserEnv>): BrowserEnv => ({
  userAgent: UA.pcChrome,
  maxTouchPoints: 0,
  hasGetUserMedia: true,
  hasWebGL: true,
  hasPeerConnection: true,
  ...overrides,
});

describe('detectBrowserSupport', () => {
  it.each([
    ['PC Chrome', env({})],
    ['Android Chrome', env({ userAgent: UA.androidChrome, maxTouchPoints: 5 })],
    ['Edge', env({ userAgent: UA.edge })],
    ['Firefox', env({ userAgent: UA.firefox })],
    ['タッチ無しの Mac Safari', env({ userAgent: UA.macSafari, maxTouchPoints: 0 })],
  ])('%s は対応', (_name, input) => {
    expect(detectBrowserSupport(input)).toEqual({ ok: true });
  });

  it.each([
    ['iPhone', env({ userAgent: UA.iphone, maxTouchPoints: 5 })],
    ['iPhone の Chrome', env({ userAgent: UA.iphoneChrome, maxTouchPoints: 5 })],
    ['iPadOS（Macintosh を名乗りタッチあり）', env({ userAgent: UA.ipadOs, maxTouchPoints: 5 })],
  ])('%s は非対応で理由に iPad を含む', (_name, input) => {
    const result = detectBrowserSupport(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('iPad');
  });

  it('maxTouchPoints が 1 の Macintosh は iPad とみなさない', () => {
    expect(detectBrowserSupport(env({ userAgent: UA.macSafari, maxTouchPoints: 1 }))).toEqual({
      ok: true,
    });
  });

  it.each([
    ['getUserMedia', { hasGetUserMedia: false }, 'カメラ'],
    ['WebGL', { hasWebGL: false }, 'WebGL'],
    ['RTCPeerConnection', { hasPeerConnection: false }, 'WebRTC'],
  ])('%s が無ければ非対応で不足を理由に出す', (_name, overrides, keyword) => {
    const result = detectBrowserSupport(env(overrides));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain(keyword);
  });
});
