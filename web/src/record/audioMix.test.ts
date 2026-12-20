import { describe, expect, it } from 'vitest';
import { BGM_GAIN, VOICE_GAIN, createRecordingAudioMix } from './audioMix';

class FakeNode {
  readonly gain = { value: 1 };
  readonly connected = new Set<unknown>();
  connect(target: unknown): void {
    this.connected.add(target);
  }
  disconnect(): void {
    this.connected.clear();
  }
}

function setup() {
  const speaker = {};
  const recordingStream = {} as MediaStream;
  const recordingDestination = Object.assign(new FakeNode(), { stream: recordingStream });
  const bus = new FakeNode();
  const voiceBus = new FakeNode();
  const gains = [bus, voiceBus];
  const sources: FakeNode[] = [];
  const audioContext = {
    destination: speaker,
    createMediaStreamDestination: () => recordingDestination,
    createGain: () => gains.shift() ?? new FakeNode(),
    createMediaStreamSource: () => {
      const source = new FakeNode();
      sources.push(source);
      return source;
    },
  } as unknown as AudioContext;
  return { audioContext, speaker, recordingDestination, bus, voiceBus, sources, recordingStream };
}

function firstSource(sources: FakeNode[]): FakeNode {
  const source = sources[0];
  if (source === undefined) throw new Error('no media stream source was created');
  return source;
}

describe('createRecordingAudioMix', () => {
  it('lowers the BGM bus gain so voices are not buried', () => {
    const { audioContext, bus } = setup();
    createRecordingAudioMix(audioContext);
    expect(bus.gain.value).toBe(BGM_GAIN);
  });

  it('boosts the voice bus gain for the recording', () => {
    const { audioContext, voiceBus } = setup();
    createRecordingAudioMix(audioContext);
    expect(voiceBus.gain.value).toBe(VOICE_GAIN);
  });

  it('connects the BGM bus to both the speaker and the recording destination', () => {
    const { audioContext, speaker, recordingDestination, bus } = setup();
    createRecordingAudioMix(audioContext);
    expect(bus.connected).toEqual(new Set([speaker, recordingDestination]));
  });

  it('exposes the recording destination stream', () => {
    const { audioContext, recordingStream } = setup();
    expect(createRecordingAudioMix(audioContext).stream).toBe(recordingStream);
  });

  it('routes added streams through the voice bus to the recording destination only', () => {
    const { audioContext, recordingDestination, voiceBus, sources } = setup();
    createRecordingAudioMix(audioContext).addStream({} as MediaStream);
    expect([firstSource(sources).connected, voiceBus.connected]).toEqual([
      new Set([voiceBus]),
      new Set([recordingDestination]),
    ]);
  });

  it('ignores adding the same stream twice', () => {
    const { audioContext, sources } = setup();
    const mix = createRecordingAudioMix(audioContext);
    const stream = {} as MediaStream;
    mix.addStream(stream);
    mix.addStream(stream);
    expect(sources).toHaveLength(1);
  });

  it('disconnects the bus and all added streams on dispose', () => {
    const { audioContext, bus, sources } = setup();
    const mix = createRecordingAudioMix(audioContext);
    mix.addStream({} as MediaStream);
    mix.dispose();
    expect([bus.connected.size, firstSource(sources).connected.size]).toEqual([0, 0]);
  });
});
