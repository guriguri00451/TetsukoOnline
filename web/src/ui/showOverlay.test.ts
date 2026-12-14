import { describe, expect, it } from 'vitest';
import { buildCueText, CUE_WAITING_TEXT, formatRemaining } from './showOverlay';

describe('formatRemaining', () => {
  it.each([
    [0, '0:00'],
    [1, '0:01'],
    [59_999, '1:00'],
    [60_000, '1:00'],
    [300_000, '5:00'],
    [-5, '0:00'],
  ])('%dms は %s になる（端数は切り上げ）', (ms, expected) => {
    expect(formatRemaining(ms)).toBe(expected);
  });
});

describe('buildCueText', () => {
  it('全項目あれば肩書き・呼び名・紹介を全部入れる', () => {
    expect(buildCueText({ name: 'たろう', title: '大学生', intro: '趣味は釣りです' })).toBe(
      '本日のゲストは、大学生のたろうさん。趣味は釣りです',
    );
  });

  it('肩書きが空なら「の」ごと省く', () => {
    expect(buildCueText({ name: 'たろう', title: '', intro: '趣味は釣りです' })).toBe(
      '本日のゲストは、たろうさん。趣味は釣りです',
    );
  });

  it('紹介が空なら末尾を省く', () => {
    expect(buildCueText({ name: 'たろう', title: '大学生', intro: '' })).toBe(
      '本日のゲストは、大学生のたろうさん。',
    );
  });

  it('呼び名だけでも文になる', () => {
    expect(buildCueText({ name: 'たろう', title: '', intro: '' })).toBe(
      '本日のゲストは、たろうさん。',
    );
  });

  it('未受信なら受信中の文言', () => {
    expect(buildCueText(null)).toBe(CUE_WAITING_TEXT);
  });
});
