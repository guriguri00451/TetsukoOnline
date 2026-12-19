/** lib.dom に SpeechRecognition の型がないため、使う範囲だけ宣言する */
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative | undefined;
}
interface RecognitionEvent {
  readonly results: { readonly length: number; [index: number]: RecognitionResult | undefined };
}
export interface RecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
export type RecognitionConstructor = new () => RecognitionInstance;

export interface SpeechRecognizer {
  /** 認識するか。パートの切り替えで毎フレーム呼んでよい（同じ値なら何もしない） */
  setEnabled: (isEnabled: boolean) => void;
}

/** 続けて失敗したら諦める回数。権限がない・サービスに届かないときに無限に再起動しない */
const MAX_CONSECUTIVE_ERRORS = 3;
/** 認識が止まったあと再起動するまでの待ち。即時だと Chrome が弾くことがある */
const RESTART_DELAY_MS = 300;

export function findRecognitionConstructor(
  scope: Record<string, unknown> = globalThis as unknown as Record<string, unknown>,
): RecognitionConstructor | null {
  const found = scope['SpeechRecognition'] ?? scope['webkitSpeechRecognition'];
  return typeof found === 'function' ? (found as RecognitionConstructor) : null;
}

/**
 * 自分のマイクの声を音声認識する（Chrome の Web Speech API。音声は Google のサーバへ送られる）。
 * 認識は数十秒で勝手に止まるため、有効な間は再起動し続ける。未対応なら何もしない。
 */
export function createSpeechRecognizer(
  Constructor: RecognitionConstructor | null,
  onResult: (text: string, isFinal: boolean) => void,
  schedule: (callback: () => void, delayMs: number) => void = (callback, delayMs) => {
    setTimeout(callback, delayMs);
  },
): SpeechRecognizer {
  let isEnabled = false;
  let isRunning = false;
  let errorCount = 0;
  let isGivenUp = false;
  let instance: RecognitionInstance | null = null;

  const start = (): void => {
    if (!Constructor || !isEnabled || isRunning || isGivenUp) return;
    const recognition = new Constructor();
    recognition.lang = 'ja-JP';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      errorCount = 0;
      const last = event.results[event.results.length - 1];
      // セッション全体ではなく直近の 1 発話だけを字幕にする
      const text = last?.[0]?.transcript ?? '';
      onResult(text, last?.isFinal ?? false);
    };
    recognition.onerror = (event) => {
      // 無音（no-speech）や中断は普通に起きる。続けて起きる本物の失敗だけ数える
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      errorCount += 1;
      if (errorCount >= MAX_CONSECUTIVE_ERRORS) {
        isGivenUp = true;
        console.warn(`[caption] 音声認識を停止しました: ${event.error}`);
      }
    };
    recognition.onend = () => {
      isRunning = false;
      instance = null;
      if (isEnabled) schedule(start, RESTART_DELAY_MS);
    };
    instance = recognition;
    isRunning = true;
    try {
      recognition.start();
    } catch (error) {
      isRunning = false;
      instance = null;
      console.warn('[caption] 音声認識を開始できませんでした', error);
    }
  };

  return {
    setEnabled(next) {
      if (next === isEnabled) return;
      isEnabled = next;
      if (next) start();
      else instance?.stop();
    },
  };
}
