import { describe, expect, it, vi } from 'vitest';
import {
  createSpeechRecognizer,
  findRecognitionConstructor,
  type RecognitionConstructor,
  type RecognitionInstance,
} from './recognizer';

function setup() {
  const instances: RecognitionInstance[] = [];
  class FakeRecognition implements RecognitionInstance {
    lang = '';
    continuous = false;
    interimResults = false;
    onresult: RecognitionInstance['onresult'] = null;
    onerror: RecognitionInstance['onerror'] = null;
    onend: RecognitionInstance['onend'] = null;
    start = vi.fn();
    stop = vi.fn();
    constructor() {
      instances.push(this);
    }
  }
  const onResult = vi.fn();
  const scheduled: (() => void)[] = [];
  const recognizer = createSpeechRecognizer(
    FakeRecognition as unknown as RecognitionConstructor,
    onResult,
    (callback) => scheduled.push(callback),
  );
  return { instances, onResult, scheduled, recognizer };
}

describe('createSpeechRecognizer', () => {
  it('有効にすると日本語・連続・途中結果ありで開始する', () => {
    const { instances, recognizer } = setup();
    recognizer.setEnabled(true);
    expect(instances[0]).toMatchObject({ lang: 'ja-JP', continuous: true, interimResults: true });
  });
  it('同じ値を繰り返し渡しても 1 回しか開始しない', () => {
    const { instances, recognizer } = setup();
    recognizer.setEnabled(true);
    recognizer.setEnabled(true);
    expect(instances).toHaveLength(1);
  });
  it('無効にすると止める', () => {
    const { instances, recognizer } = setup();
    recognizer.setEnabled(true);
    recognizer.setEnabled(false);
    expect(instances[0]?.stop).toHaveBeenCalledTimes(1);
  });
  it('認識が勝手に終わっても有効なうちは再起動する', () => {
    const { instances, scheduled, recognizer } = setup();
    recognizer.setEnabled(true);
    instances[0]?.onend?.();
    scheduled.forEach((callback) => callback());
    expect(instances).toHaveLength(2);
  });
  it('無効にしたあとは終了しても再起動しない', () => {
    const { instances, scheduled, recognizer } = setup();
    recognizer.setEnabled(true);
    recognizer.setEnabled(false);
    instances[0]?.onend?.();
    expect(scheduled).toHaveLength(0);
  });
  it('直近の発話のテキストと確定状態を渡す', () => {
    const { instances, onResult, recognizer } = setup();
    recognizer.setEnabled(true);
    instances[0]?.onresult?.({
      results: {
        length: 2,
        0: { isFinal: true, length: 1, 0: { transcript: '古い' } },
        1: { isFinal: false, length: 1, 0: { transcript: 'こんにちは' } },
      },
    });
    expect(onResult).toHaveBeenCalledWith('こんにちは', false);
  });
  it('本物のエラーが続いたら諦めて再起動しない', () => {
    const { instances, scheduled, recognizer } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    recognizer.setEnabled(true);
    for (let count = 0; count < 3; count += 1) instances[0]?.onerror?.({ error: 'not-allowed' });
    instances[0]?.onend?.();
    scheduled.forEach((callback) => callback());
    expect(instances).toHaveLength(1);
  });
  it('未対応ブラウザ（コンストラクタなし）では何も起きない', () => {
    const recognizer = createSpeechRecognizer(null, vi.fn());
    expect(() => recognizer.setEnabled(true)).not.toThrow();
  });
});

describe('findRecognitionConstructor', () => {
  it('標準名が無ければ webkit 接頭辞を使う', () => {
    const webkit = function webkit() {};
    expect(findRecognitionConstructor({ webkitSpeechRecognition: webkit })).toBe(webkit);
  });
  it('どちらも無ければ null', () => {
    expect(findRecognitionConstructor({})).toBeNull();
  });
});
