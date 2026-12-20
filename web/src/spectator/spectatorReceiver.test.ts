import { describe, expect, it, vi } from 'vitest';
import type { ServerMessage, SignalPayload } from '@tetsuko/shared';
import { createSpectatorReceiver } from './spectatorReceiver';

class FakeConnection {
  localDescription: { sdp: string } | null = null;
  readonly remoteDescriptions: RTCSessionDescriptionInit[] = [];
  readonly candidates: RTCIceCandidateInit[] = [];
  isClosed = false;
  addEventListener = vi.fn();
  createAnswer = () => Promise.resolve({ type: 'answer' as const, sdp: 'answer-sdp' });
  setLocalDescription = (description: { sdp: string }) => {
    this.localDescription = { sdp: description.sdp };
    return Promise.resolve();
  };
  setRemoteDescription = (description: RTCSessionDescriptionInit) => {
    this.remoteDescriptions.push(description);
    return Promise.resolve();
  };
  addIceCandidate = (candidate: RTCIceCandidateInit) => {
    this.candidates.push(candidate);
    return Promise.resolve();
  };
  close = () => {
    this.isClosed = true;
  };
}

const signal = (payload: SignalPayload): ServerMessage => ({ type: 'signal', payload });
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

function setup() {
  const connections: FakeConnection[] = [];
  const configs: RTCConfiguration[] = [];
  const sent: SignalPayload[] = [];
  const receiver = createSpectatorReceiver({
    sendSignal: (payload) => sent.push(payload),
    onStream: () => undefined,
    onWarn: () => undefined,
    createConnection: (config) => {
      configs.push(config);
      const connection = new FakeConnection();
      connections.push(connection);
      return connection as unknown as RTCPeerConnection;
    },
  });
  return { receiver, connections, configs, sent };
}

describe('createSpectatorReceiver', () => {
  it('answers an offer using the ice servers from watching', async () => {
    const { receiver, connections, configs, sent } = setup();
    const iceServers = [{ urls: 'turn:turn.test:3478', username: 'u', credential: 'c' }];
    receiver.handleServerMessage({ type: 'watching', iceServers });
    receiver.handleServerMessage(signal({ sdp: 'offer-sdp' }));
    await flush();
    expect(configs[0]?.iceServers).toEqual(iceServers);
    expect(connections[0]?.remoteDescriptions).toEqual([{ type: 'offer', sdp: 'offer-sdp' }]);
    expect(sent).toEqual([{ sdp: 'answer-sdp' }]);
  });

  it('replaces the old connection when the host sends a new offer', async () => {
    const { receiver, connections } = setup();
    receiver.handleServerMessage(signal({ sdp: 'offer-1' }));
    await flush();
    receiver.handleServerMessage(signal({ sdp: 'offer-2' }));
    await flush();
    expect(connections).toHaveLength(2);
    expect(connections[0]?.isClosed).toBe(true);
  });

  it('adds candidates that arrive after the offer', async () => {
    const { receiver, connections } = setup();
    receiver.handleServerMessage(signal({ sdp: 'offer-1' }));
    await flush();
    receiver.handleServerMessage(signal({ candidate: 'cand-1' }));
    await flush();
    expect(connections[0]?.candidates).toEqual([{ candidate: 'cand-1', sdpMLineIndex: 0 }]);
  });

  it('ignores messages unrelated to the connection', async () => {
    const { receiver, connections } = setup();
    receiver.handleServerMessage({ type: 'session-status', host: 'paired', guest: 'paired' });
    await flush();
    expect(connections).toHaveLength(0);
  });
});
