import { describe, expect, it } from 'vitest';
import {
  buildOpeningScript,
  captionFor,
  findActiveLine,
  paginateCaption,
  type ScriptLine,
} from './script';

const line = (overrides: Partial<ScriptLine> = {}): ScriptLine => ({
  speaker: 'host',
  text: 'テスト',
  startMs: 1000,
  endMs: 5000,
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
  it('紹介文が null なら紹介の行を含めない', () => {
    expect(buildOpeningScript(null).some((entry) => entry.text === '紹介')).toBe(false);
  });
  it('紹介文があれば最後の行に入れる', () => {
    expect(buildOpeningScript('紹介').at(-1)).toMatchObject({ text: '紹介' });
  });
});
