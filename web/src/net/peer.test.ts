import type { ServerMessage } from '@tetsuko/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPeer, type PeerOptions } from './peer';

const matchedAsHost: ServerMessage = { type: 'matched', role: 'host', iceServers: [] };
const matchedAsGuest: ServerMessage = { type: 'matched', role: 'guest', iceServers: [] };

interface FakeChannel {
  readyState: string;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
}

interface FakeConnectionConfig {
  getParameters?: () => unknown;
  channel?: FakeChannel;
}

let constructedCount = 0;
let connectionConfig: FakeConnectionConfig = {};

// ブラウザ API の境界だけを差し替える。peer.ts 自体はそのまま動かす。
class FakeRTCPeerConnection {
  localDescription: { sdp: string } | null = null;
  connectionState = 'new';

  constructor() {
    constructedCount += 1;
  }

  addTrack(track: MediaStreamTrack): unknown {
    const sender = {
      track,
      getParameters: connectionConfig.getParameters ?? (() => ({ encodings: [{}] })),
      setParameters: vi.fn().mockResolvedValue(undefined),
    };
    (this as { senders?: unknown[] }).senders = [
      ...((this as { senders?: unknown[] }).senders ?? []),
      sender,
    ];
    return sender;
  }

  getSenders(): unknown[] {
    return (this as { senders?: unknown[] }).senders ?? [];
  }

  createDataChannel(): FakeChannel {
    return connectionConfig.channel ?? makeChannel('connecting');
  }

  createOffer = vi.fn().mockResolvedValue({ type: 'offer', sdp: 'offer-sdp' });
  createAnswer = vi.fn().mockResolvedValue({ type: 'answer', sdp: 'answer-sdp' });
  setRemoteDescription = vi.fn().mockResolvedValue(undefined);
  addIceCandidate = vi.fn().mockResolvedValue(undefined);
  getStats = vi.fn();
  addEventListener = vi.fn();
  close = vi.fn();

  setLocalDescription(description: { sdp: string }): Promise<void> {
    this.localDescription = { sdp: description.sdp };
    return Promise.resolve();
  }
}

function makeChannel(readyState: string): FakeChannel {
  return {
    readyState,
    send: vi.fn(),
    close: vi.fn(),
    addEventListener: vi.fn(),
  };
}

function makeOptions(): PeerOptions {
  return {
    videoTrack: {} as MediaStreamTrack,
    audioTrack: {} as MediaStreamTrack,
    sendSignal: vi.fn(),
    onRemoteTrack: vi.fn(),
    onPeerMessage: vi.fn(),
    onConnectionFailed: vi.fn(),
    onError: vi.fn(),
  };
}

// queue は Promise チェーンなので、マイクロタスクを十分に回して完了させる（実時間は待たない）。
async function flushQueue(): Promise<void> {
  for (let i = 0; i < 50; i += 1) await Promise.resolve();
}

beforeEach(() => {
  constructedCount = 0;
  connectionConfig = {};
  vi.stubGlobal('RTCPeerConnection', FakeRTCPeerConnection);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('createPeer', () => {
  it('close() 後に queue 済みの create-offer が走っても RTCPeerConnection を生成しない', async () => {
    const peer = createPeer(makeOptions());

    peer.handleServerMessage(matchedAsHost);
    peer.close();
    await flushQueue();

    expect(constructedCount).toBe(0);
  });

  it('close() 後に queue 済みの apply-offer が走っても RTCPeerConnection を生成しない', async () => {
    const peer = createPeer(makeOptions());

    peer.handleServerMessage(matchedAsGuest);
    peer.handleServerMessage({ type: 'signal', payload: { sdp: 'offer-sdp' } });
    peer.close();
    await flushQueue();

    expect(constructedCount).toBe(0);
  });

  it('close() の後に積んだ create-offer は新しい接続を作り SDP を送る（再マッチ）', async () => {
    const options = makeOptions();
    const peer = createPeer(options);
    peer.handleServerMessage(matchedAsHost);
    await flushQueue();
    peer.close();
    const constructedBeforeRematch = constructedCount;

    peer.handleServerMessage(matchedAsHost);
    await flushQueue();

    expect(constructedCount).toBe(constructedBeforeRematch + 1);
    expect(options.sendSignal).toHaveBeenLastCalledWith({ sdp: 'offer-sdp' });
  });

  it('limitVideoBitrate が throw しても warn を出して localDescription を送る', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    connectionConfig = {
      getParameters: () => {
        throw new Error('parameters unavailable');
      },
    };
    const options = makeOptions();
    const peer = createPeer(options);

    peer.handleServerMessage(matchedAsHost);
    await flushQueue();

    expect(options.sendSignal).toHaveBeenCalledWith({ sdp: 'offer-sdp' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('parameters unavailable'));
  });

  it('channel.send が InvalidStateError を投げても呼び出し元に例外を伝えず false を返す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const channel = makeChannel('open');
    channel.send.mockImplementation(() => {
      throw new DOMException('closing', 'InvalidStateError');
    });
    connectionConfig = { channel };
    const peer = createPeer(makeOptions());
    peer.handleServerMessage(matchedAsHost);
    await flushQueue();

    const result = peer.sendPeerMessage({ type: 'face:lost', sentAt: 10 });

    expect(result).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('InvalidStateError'));
  });
});
