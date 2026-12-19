import type { ScriptLine } from './script';

/** 日本語 TTS の標準速度（rate=1）での目安。窓に収まるよう rate を決めるのに使う */
const CHARS_PER_SECOND_AT_NORMAL_RATE = 6;
export const MIN_SPEECH_RATE = 0.9;
export const MAX_SPEECH_RATE = 1.5;

/** 台本の時間枠で読み終わるような rate。極端に速く・遅くはしない */
export function speechRateFor(line: ScriptLine): number {
  const seconds = (line.endMs - line.startMs) / 1000;
  const needed = Array.from(line.text).length / CHARS_PER_SECOND_AT_NORMAL_RATE / seconds;
  return Math.min(MAX_SPEECH_RATE, Math.max(MIN_SPEECH_RATE, needed));
}

export interface SpeechNarrator {
  /** 毎フレーム呼ぶ。読み上げ対象の行が変わったときだけ読み始め、対象が無くなれば止める */
  sync: (line: ScriptLine | null) => void;
  cancel: () => void;
}

type Synth = Pick<SpeechSynthesis, 'speak' | 'cancel' | 'getVoices'>;

/**
 * speechSynthesis で台本を読み上げる。未対応ブラウザ（synth が undefined）では何もしない。
 * 声は端末依存で、録画の音声には入らない（MediaRecorder に合成できないため。docs 参照）。
 */
export function createSpeechNarrator(
  synth: Synth | undefined,
  createUtterance: (text: string) => SpeechSynthesisUtterance = (text) =>
    new SpeechSynthesisUtterance(text),
): SpeechNarrator {
  let spokenKey: string | null = null;
  return {
    sync(line) {
      if (!synth) return;
      const key = line?.speak ? `${line.startMs}:${line.text}` : null;
      if (key === spokenKey) return;
      // 読み上げ中に行が切り替わる（スキップ・紹介文の更新）ときは前の声を止める
      if (spokenKey !== null) synth.cancel();
      spokenKey = key;
      if (!line || key === null) return;
      const utterance = createUtterance(line.text);
      utterance.lang = 'ja-JP';
      utterance.rate = speechRateFor(line);
      const voice = synth.getVoices().find((candidate) => candidate.lang.startsWith('ja'));
      if (voice) utterance.voice = voice;
      synth.speak(utterance);
    },
    cancel() {
      if (!synth) return;
      if (spokenKey !== null) synth.cancel();
      spokenKey = null;
    },
  };
}
