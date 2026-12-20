import { describe, expect, it } from 'vitest';
import { SEATED_MS } from './guestEntrance';
import {
  buildOpeningScript,
  captionFor,
  findActiveLine,
  paginateCaption,
  readingDurationMs,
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
  const profile = { name: 'たろう', title: '大学生', intro: '釣りが趣味' };
  const texts = (lines: ScriptLine[]) => lines.map((entry) => entry.text);

  it('ゲスト情報が null なら紹介の行を含めない', () => {
    expect(texts(buildOpeningScript(null)).join('')).not.toContain('たろう');
  });
  it('肩書き・呼び名・紹介を穴埋めした行が入る', () => {
    const joined = texts(buildOpeningScript(profile));
    expect(joined).toContain('今日のお客様は、大学生のたろうさんです。');
    expect(joined).toContain('たろうさんは、釣りが趣味だそうです。');
  });
  it('行は重ならず、順に並ぶ', () => {
    const lines = buildOpeningScript(profile);
    lines.slice(1).forEach((entry, index) => {
      expect(entry.startMs).toBeGreaterThan(lines[index]?.endMs ?? Infinity);
    });
  });
  it('行の長さは文字数が多いほど長い', () => {
    expect(readingDurationMs('あ'.repeat(30))).toBeGreaterThan(readingDurationMs('あ'.repeat(10)));
  });
});

describe('OP 台本の長さと入場演出', () => {
  const scriptEndMs = (profile: { name: string; title: string; intro: string } | null): number => {
    const lines = buildOpeningScript(profile);
    return Math.max(...lines.map((line) => line.endMs));
  };

  it('ふつうのゲスト情報なら、台本は入場の着席完了（18s）の前後 5 秒以内に終わる', () => {
    const profile = { name: '山田太郎', title: '俳優', intro: '最近は料理にはまっている' };

    expect(Math.abs(scriptEndMs(profile) - SEATED_MS)).toBeLessThan(5000);
  });

  it('ゲスト情報が未着の間は最初の 1 行だけで、入場の途中で終わる', () => {
    expect(scriptEndMs(null)).toBeLessThan(10_000);
  });
});
