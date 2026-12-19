// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  buildCueText,
  CUE_WAITING_TEXT,
  formatRemaining,
  getShowOverlay,
  renderShowOverlay,
  SHOW_LOGO_URL,
  SHOW_TITLE,
  type ShowOverlay,
  type ShowOverlayState,
} from './showOverlay';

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

describe('名前テロップ', () => {
  const baseState: ShowOverlayState = {
    kind: 'opening',
    label: 'オープニング',
    remainingMs: 1000,
    role: 'host',
    canSkip: false,
    guestProfile: { name: 'たろう', title: '', intro: '' },
    topicText: null,
    topicChoices: [],
    choiceRemainingMs: 0,
    caption: null,
  };

  function mountOverlay(): ShowOverlay {
    document.body.innerHTML = `
      <div id="show" hidden>
        <span id="show-segment"></span><span id="show-clock"></span>
        <button id="show-skip"></button>
        <div id="show-opening"><div id="show-opening-title"></div><div id="show-opening-flowers"></div></div>
        <canvas id="show-caption-plane" hidden></canvas>
        <div id="show-name" hidden></div>
        <div id="show-topic-choices" hidden><div id="show-choice-prompt"></div><div id="show-choice-list"></div></div>
        <div id="show-topic" hidden><span id="show-topic-text"></span></div>
        <div id="show-ending" hidden><div id="show-ending-flowers"></div></div>
      </div>`;
    return getShowOverlay();
  }

  it('「今日のお客様は ○○さん」の形式になる', () => {
    const overlay = mountOverlay();
    renderShowOverlay(overlay, baseState);
    expect(overlay.nameTelop.textContent).toBe('今日のお客様は たろうさん');
  });

  it('呼び名に <script> が入っても要素にならず、そのまま文字として出る', () => {
    const overlay = mountOverlay();
    const name = '<script>alert(1)</script>';
    renderShowOverlay(overlay, { ...baseState, guestProfile: { name, title: '', intro: '' } });
    expect(overlay.nameTelop.textContent).toBe(`今日のお客様は ${name}さん`);
    expect(overlay.nameTelop.querySelector('script')).toBeNull();
  });

  it('オープニングタイトルにロゴ画像を表示し、再描画しても作り直さない', () => {
    const overlay = mountOverlay();
    renderShowOverlay(overlay, baseState);
    const first = overlay.openingTitle.querySelector('img');
    expect(first).not.toBeNull();
    expect(first?.getAttribute('src')).toBe(SHOW_LOGO_URL);
    expect(first?.getAttribute('alt')).toBe(SHOW_TITLE);
    renderShowOverlay(overlay, baseState);
    expect(overlay.openingTitle.querySelector('img')).toBe(first);
  });
});
