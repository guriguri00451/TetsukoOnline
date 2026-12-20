import { describe, expect, it, vi } from 'vitest';
import type { ServerMessage, SignalPayload } from '@tetsuko/shared';
import { createSpectatorSender, SPECTATOR_VIDEO_MAX_BITRATE_BPS } from './spectatorSender';

class FakeConnection {
  connectionState: RTCPeerConnectionState = 'new';
  localDescription: { sdp: string } | null = null;
  readonly remoteDescriptions: RTCSessionDescriptionInit[] = [];
  readonly candidates: RTCIceCandidateInit[] = [];
  readonly encoding: { maxBitrate?: number } = {};
  isClosed = false;
  readonly sender: {
    track: MediaStreamTrack;
    getParameters: () => unknown;
    setParameters: () => Promise<void>;
  };

  constructor(videoTrack: MediaStreamTrack) {
    this.sender = {
      track: videoTrack,
      getParameters: () => ({ encodings: [this.encoding] }),
      setParameters: () => Promise.resolve(),
    };
  }

  addTrack = vi.fn();
  addEventListener = vi.fn();
  getSenders = () => [this.sender];
  createOffer = () => Promise.resolve({ type: 'offer' as const, sdp: 'offer-sdp' });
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
    this.connectionState = 'closed';
  };
}

const ICE = [{ urls: 'stun:example.test:3478' }];
const joined: ServerMessage = { type: 'spectator-joined', iceServers: ICE };
const left: ServerMessage = { type: 'spectator-left' };
const fromSpectator = (payload: SignalPayload): ServerMessage => ({
  type: 'signal',
  payload,
  from: 'spectator',
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

function setup() {
  const videoTrack = {} as MediaStreamTrack;
  const audioTrack = {} as MediaStreamTrack;
  const connections: FakeConnection[] = [];
  const sent: SignalPayload[] = [];
  const activity: boolean[] = [];
  const sender = createSpectatorSender({
    videoTrack,
    audioTrack,
    sendSignal: (payload) => sent.push(payload),
    onActiveChange: (isActive) => activity.push(isActive),
    createConnection: () => {
      const connection = new FakeConnection(videoTrack);
      connections.push(connection);
      return connection as unknown as RTCPeerConnection;
    },
  });
  return { sender, connections, sent, activity };
}

describe('createSpectatorSender', () => {
  it('sends an offer with a bitrate limit when a spectator joins', async () => {
    const { sender, connections, sent, activity } = setup();
    expect(sender.handleServerMessage(joined)).toBe(true);
    await flush();
    expect(sent).toEqual([{ sdp: 'offer-sdp' }]);
    expect(connections[0]?.encoding.maxBitrate).toBe(SPECTATOR_VIDEO_MAX_BITRATE_BPS);
    expect(activity).toEqual([true]);
  });

  it('does not rebuild a live connection when joined is sent again', async () => {
    const { sender, connections } = setup();
    sender.handleServerMessage(joined);
    await flush();
    sender.handleServerMessage(joined);
    await flush();
    expect(connections).toHaveLength(1);
  });

  it('rebuilds the connection after the previous one failed', async () => {
    const { sender, connections } = setup();
    sender.handleServerMessage(joined);
    await flush();
    if (connections[0]) connections[0].connectionState = 'failed';
    sender.handleServerMessage(joined);
    await flush();
    expect(connections).toHaveLength(2);
  });

  it('applies the answer and buffers candidates that arrive before it', async () => {
    const { sender, connections } = setup();
    sender.handleServerMessage(joined);
    await flush();
    sender.handleServerMessage(fromSpectator({ candidate: 'cand-1' }));
    sender.handleServerMessage(fromSpectator({ sdp: 'answer-sdp' }));
    await flush();
    expect(connections[0]?.remoteDescriptions).toEqual([{ type: 'answer', sdp: 'answer-sdp' }]);
    expect(connections[0]?.candidates).toEqual([{ candidate: 'cand-1', sdpMLineIndex: 0 }]);
  });

  it('closes the connection and goes inactive when the spectator leaves', async () => {
    const { sender, connections, activity } = setup();
    sender.handleServerMessage(joined);
    await flush();
    sender.handleServerMessage(left);
    expect(connections[0]?.isClosed).toBe(true);
    expect(sender.isActive()).toBe(false);
    expect(activity).toEqual([true, false]);
  });

  it('ignores messages that are not for the spectator connection', () => {
    const { sender } = setup();
    expect(sender.handleServerMessage({ type: 'peer-left' })).toBe(false);
    expect(sender.handleServerMessage({ type: 'signal', payload: { sdp: 'x' } })).toBe(false);
  });
});
