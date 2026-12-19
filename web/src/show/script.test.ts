import { describe, expect, it, vi } from 'vitest';
import {
  buildOpeningScript,
  captionFor,
  findActiveLine,
  paginateCaption,
  type ScriptLine,
} from './script';
import { createSpeechNarrator, MAX_SPEECH_RATE, MIN_SPEECH_RATE, speechRateFor } from './speech';

const line = (overrides: Partial<ScriptLine> = {}): ScriptLine => ({
  speaker: 'host',
  text: 'テスト',
  startMs: 1000,
  endMs: 5000,
  speak: false,
  ...overrides,
});

describe('findActiveLine', () => {
  it('開始前は null を返す', () => {
    expect(findActiveLine([line()], 999)).toBeNull();
  });
  it('開始ちょうどの行を返す', () => {
    expect(findActiveLine([line()], 1000)).not.toBeNull();
  });
  it('終了ちょうどでは null を返す（半開区間）', () => {
    expect(findActiveLine([line()], 5000)).toBeNull();
  });
});

describe('paginateCaption', () => {
  it('空文字は 0 ページ', () => {
    expect(paginateCaption('')).toEqual([]);
  });
  it('文の頭で改行し、最大行数ごとにページを分ける', () => {
    expect(paginateCaption('あ。い。う。', 20, 2)).toEqual([['あ。', 'い。'], ['う。']]);
  });
  it('1 行の文字数を超えたら折り返す', () => {
    expect(paginateCaption('ああああああ', 4, 2)).toEqual([['ああああ', 'ああ']]);
  });
  it('句点を行頭に置かず直前の行にぶら下げる', () => {
    expect(paginateCaption('ああああ。', 4, 2)).toEqual([['ああああ。']]);
  });
});

describe('captionFor', () => {
  const long = line({ text: 'あ。い。う。', startMs: 0, endMs: 6000 });
  it('開始直後は最初のページ', () => {
    expect(captionFor(long, 0)?.rows).toEqual(['あ。', 'い。']);
  });
  it('終盤は最後のページ', () => {
    expect(captionFor(long, 5900)?.rows).toEqual(['う。']);
  });
});

describe('buildOpeningScript', () => {
  it('紹介文が null なら読み上げる行を含めない', () => {
    expect(buildOpeningScript(null).some((entry) => entry.speak)).toBe(false);
  });
  it('紹介文があれば最後の行を読み上げ対象にする', () => {
    expect(buildOpeningScript('紹介').at(-1)).toMatchObject({ text: '紹介', speak: true });
  });
});

describe('speechRateFor', () => {
  it('短い文は下限に丸める', () => {
    expect(speechRateFor(line({ text: 'あ' }))).toBe(MIN_SPEECH_RATE);
  });
  it('長すぎる文は上限に丸める', () => {
    expect(speechRateFor(line({ text: 'あ'.repeat(500) }))).toBe(MAX_SPEECH_RATE);
  });
});

describe('createSpeechNarrator', () => {
  const setup = () => {
    const synth = { speak: vi.fn(), cancel: vi.fn(), getVoices: () => [] };
    const narrator = createSpeechNarrator(synth, (text) => ({ text }) as SpeechSynthesisUtterance);
    return { synth, narrator };
  };
  it('同じ行を毎フレーム渡しても 1 回しか読まない', () => {
    const { synth, narrator } = setup();
    narrator.sync(line({ speak: true }));
    narrator.sync(line({ speak: true }));
    expect(synth.speak).toHaveBeenCalledTimes(1);
  });
  it('読み上げ中に行が無くなったら止める', () => {
    const { synth, narrator } = setup();
    narrator.sync(line({ speak: true }));
    narrator.sync(null);
    expect(synth.cancel).toHaveBeenCalledTimes(1);
  });
  it('字幕のみの行では読まない', () => {
    const { synth, narrator } = setup();
    narrator.sync(line({ speak: false }));
    expect(synth.speak).not.toHaveBeenCalled();
  });
  it('未対応環境では何も起きない', () => {
    expect(() => createSpeechNarrator(undefined).sync(line({ speak: true }))).not.toThrow();
  });
});
