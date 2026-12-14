import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TURN_CREDENTIAL_TTL_SECONDS, TURN_REQUEST_TIMEOUT_MS, getIceServers } from './turn';

const STUN_ONLY = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const SECRETS = { TURN_KEY_ID: 'key-id', TURN_KEY_API_TOKEN: 'secret-token' };
const TURN_RESPONSE = {
  iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478'] },
    { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'user', credential: 'pass' },
  ],
};

function jsonResponse(body: unknown, status = 201): Response {
  return new Response(JSON.stringify(body), { status });
}

describe('getIceServers', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function loggedText(): string {
    return JSON.stringify(errorSpy.mock.calls);
  }

  it('builds iceServers from a successful API response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(TURN_RESPONSE));

    const result = await getIceServers(SECRETS, fetchMock);

    expect(result).toEqual(TURN_RESPONSE.iceServers);
  });

  it('requests credentials with the key id, bearer token and ttl constant', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(TURN_RESPONSE));

    await getIceServers(SECRETS, fetchMock);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://rtc.live.cloudflare.com/v1/turn/keys/key-id/credentials/generate-ice-servers',
    );
    expect(init.headers).toMatchObject({ Authorization: 'Bearer secret-token' });
    expect(JSON.parse(init.body as string)).toEqual({ ttl: TURN_CREDENTIAL_TTL_SECONDS });
  });

  it.each([
    ['both secrets are missing', {}],
    ['the key id is missing', { TURN_KEY_API_TOKEN: 'secret-token' }],
    ['the api token is empty', { TURN_KEY_ID: 'key-id', TURN_KEY_API_TOKEN: '' }],
  ])('returns STUN only without calling fetch when %s', async (_name, secrets) => {
    const fetchMock = vi.fn();

    const result = await getIceServers(secrets, fetchMock);

    expect(result).toEqual(STUN_ONLY);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([400, 401, 429, 500, 503])('returns STUN only on HTTP %i', async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: 'x' }, status));

    expect(await getIceServers(SECRETS, fetchMock)).toEqual(STUN_ONLY);
  });

  it('returns STUN only when the body is not valid JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('<html>oops', { status: 201 }));

    expect(await getIceServers(SECRETS, fetchMock)).toEqual(STUN_ONLY);
  });

  it.each([
    ['iceServers is missing', {}],
    ['iceServers is empty', { iceServers: [] }],
    ['an entry has the wrong shape', { iceServers: [{ url: 'turn:x' }] }],
  ])('returns STUN only when %s', async (_name, body) => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(body));

    expect(await getIceServers(SECRETS, fetchMock)).toEqual(STUN_ONLY);
  });

  it('drops urls ending in :53 and keeps the rest', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        iceServers: [
          { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] },
          {
            urls: ['turn:turn.cloudflare.com:53?transport=udp', 'turn:turn.cloudflare.com:5349'],
            username: 'user',
            credential: 'pass',
          },
        ],
      }),
    );

    expect(await getIceServers(SECRETS, fetchMock)).toEqual([
      { urls: ['stun:stun.cloudflare.com:3478'] },
      { urls: ['turn:turn.cloudflare.com:5349'], username: 'user', credential: 'pass' },
    ]);
  });

  it('drops an entry whose urls are all :53', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        iceServers: [
          { urls: 'stun:stun.cloudflare.com:53' },
          { urls: ['turn:turn.cloudflare.com:3478'], username: 'u', credential: 'c' },
        ],
      }),
    );

    expect(await getIceServers(SECRETS, fetchMock)).toEqual([
      { urls: ['turn:turn.cloudflare.com:3478'], username: 'u', credential: 'c' },
    ]);
  });

  it('returns STUN only when every url is :53', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ iceServers: [{ urls: ['stun:stun.cloudflare.com:53'] }] }));

    expect(await getIceServers(SECRETS, fetchMock)).toEqual(STUN_ONLY);
  });

  it('returns STUN only when fetch rejects', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('network down'));

    expect(await getIceServers(SECRETS, fetchMock)).toEqual(STUN_ONLY);
  });

  it('returns STUN only when the request times out', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted')));
        }),
    );

    const pending = getIceServers(SECRETS, fetchMock as unknown as typeof fetch);
    await vi.advanceTimersByTimeAsync(TURN_REQUEST_TIMEOUT_MS);

    expect(await pending).toEqual(STUN_ONLY);
  });

  it('never logs the token, credentials or response body on failure', async () => {
    const body = { iceServers: [{ urls: 'x', username: 'leaky-user', credential: 'leaky-pass' }] };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(body, 500));

    await getIceServers(SECRETS, fetchMock);

    expect(errorSpy).toHaveBeenCalled();
    expect(loggedText()).not.toMatch(/secret-token|leaky-user|leaky-pass/);
  });
});
