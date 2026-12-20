export interface RecordingAudioMix {
  /** 録画先に流れる音声。映像トラックと合わせて MediaRecorder に渡す */
  readonly stream: MediaStream;
  /** MediaPlayer の出力先。スピーカーと録画先の両方へつながる */
  readonly bgmBus: GainNode;
  addStream(stream: MediaStream): void;
  dispose(): void;
}

/**
 * BGM 音源はピークがほぼ 0 dBFS（theme.wav は -2.3 dB）で、マイク音声より大きく声が埋もれる。
 * 約 -10 dB に下げる。スピーカーと録画の両方に効かせるため、バスで一括して掛ける
 */
export const BGM_GAIN = 0.2;

/**
 * マイク・相手の声は録画先にだけ掛けるブースト。スピーカー側の相手の声は <audio> の volume が
 * 上限 1.0 のため上げられず、BGM を下げて相対的に目立たせている
 */
export const VOICE_GAIN = 1.6;

export function createRecordingAudioMix(audioContext: AudioContext): RecordingAudioMix {
  const recordingDestination = audioContext.createMediaStreamDestination();
  const bgmBus = audioContext.createGain();
  bgmBus.gain.value = BGM_GAIN;
  bgmBus.connect(audioContext.destination);
  bgmBus.connect(recordingDestination);

  const voiceBus = audioContext.createGain();
  voiceBus.gain.value = VOICE_GAIN;
  voiceBus.connect(recordingDestination);

  // マイク・相手の声は録画先だけにつなぐ。スピーカーにつなぐと相手の声が <audio> と二重に鳴る
  const sources = new Map<MediaStream, MediaStreamAudioSourceNode>();

  return {
    stream: recordingDestination.stream,
    bgmBus,
    addStream(stream) {
      if (sources.has(stream)) return;
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(voiceBus);
      sources.set(stream, source);
    },
    dispose() {
      for (const source of sources.values()) source.disconnect();
      sources.clear();
      bgmBus.disconnect();
      voiceBus.disconnect();
    },
  };
}
