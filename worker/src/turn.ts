import { ICE_SERVERS_MAX_COUNT, iceServerSchema, type IceServer } from '@tetsuko/shared';

const TURN_API_BASE_URL = 'https://rtc.live.cloudflare.com/v1/turn/keys';
const STUN_URL = 'stun:stun.cloudflare.com:3478';

// 1 通話の最長を見込んだ値。短すぎると通話中に TURN が切れ、長すぎると漏れた認証情報の有効期間が延びる
export const TURN_CREDENTIAL_TTL_SECONDS = 3_600;
// マッチ成立を待たせないための上限。超えたら STUN のみで進める
export const TURN_REQUEST_TIMEOUT_MS = 5_000;

export type TurnSecrets = {
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
};

const iceServersSchema = iceServerSchema.array().min(1).max(ICE_SERVERS_MAX_COUNT);

// ブラウザがポート 53 をブロックしており、含まれていると ICE の収集待ちが延びる。
// `?transport=udp` のようなクエリ付きも対象にするため、クエリを外してから判定する
function isBlockedPortUrl(url: string): boolean {
  return (url.split('?')[0] ?? url).endsWith(':53');
}

function removeBlockedPortUrls(servers: IceServer[]): IceServer[] {
  const result: IceServer[] = [];
  for (const server of servers) {
    const urls = (Array.isArray(server.urls) ? server.urls : [server.urls]).filter(
      (url) => !isBlockedPortUrl(url),
    );
    if (urls.length > 0) result.push({ ...server, urls });
  }
  return result;
}

function stunOnly(): IceServer[] {
  return [{ urls: STUN_URL }];
}

// 失敗してもマッチングは止めず STUN のみで続ける。
// ログに出すのはステータスコードと固定文言だけ（トークン・認証情報・応答本文は出さない）
export async function getIceServers(
  secrets: TurnSecrets,
  fetchFn: typeof fetch = fetch,
): Promise<IceServer[]> {
  const { TURN_KEY_ID: keyId, TURN_KEY_API_TOKEN: apiToken } = secrets;
  if (!keyId || !apiToken) {
    console.error('turn: secrets are not configured, using STUN only');
    return stunOnly();
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TURN_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchFn(
      `${TURN_API_BASE_URL}/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: TURN_CREDENTIAL_TTL_SECONDS }),
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      console.error(
        `turn: credentials request failed (status ${response.status}), using STUN only`,
      );
      return stunOnly();
    }
    const body: unknown = await response.json();
    const parsed = iceServersSchema.safeParse(
      typeof body === 'object' && body !== null && 'iceServers' in body ? body.iceServers : null,
    );
    if (!parsed.success) {
      console.error('turn: unexpected credentials response, using STUN only');
      return stunOnly();
    }
    const usable = removeBlockedPortUrls(parsed.data);
    if (usable.length === 0) {
      console.error('turn: no usable urls in credentials response, using STUN only');
      return stunOnly();
    }
    return usable;
  } catch (error) {
    const reason = error instanceof SyntaxError ? 'invalid json' : 'request error or timeout';
    console.error(`turn: credentials request failed (${reason}), using STUN only`);
    return stunOnly();
  } finally {
    clearTimeout(timeoutId);
  }
}
