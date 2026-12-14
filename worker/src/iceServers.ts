import type { IceServer } from '@tetsuko/shared';

const CLOUDFLARE_STUN_URL = 'stun:stun.cloudflare.com:3478';

// M2 は STUN のみ。TURN の短命認証情報は T-204 でここを差し替える
export function getIceServers(): IceServer[] {
  return [{ urls: CLOUDFLARE_STUN_URL }];
}
