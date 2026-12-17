export interface RecordingAudioMix {
  /** 録画先に流れる音声。映像トラックと合わせて MediaRecorder に渡す */
  readonly stream: MediaStream;
  /** MediaPlayer の出力先。スピーカーと録画先の両方へつながる */
  readonly bgmBus: GainNode;
  addStream(stream: MediaStream): void;
  dispose(): void;
}

export function createRecordingAudioMix(audioContext: AudioContext): RecordingAudioMix {
  const recordingDestination = audioContext.createMediaStreamDestination();
  const bgmBus = audioContext.createGain();
  bgmBus.connect(audioContext.destination);
  bgmBus.connect(recordingDestination);

  // マイク・相手の声は録画先だけにつなぐ。スピーカーにつなぐと相手の声が <audio> と二重に鳴る
  const sources = new Map<MediaStream, MediaStreamAudioSourceNode>();

  return {
    stream: recordingDestination.stream,
    bgmBus,
    addStream(stream) {
      if (sources.has(stream)) return;
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(recordingDestination);
      sources.set(stream, source);
    },
    dispose() {
      for (const source of sources.values()) source.disconnect();
      sources.clear();
      bgmBus.disconnect();
    },
  };
}
