// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hideEntryScreens, onRetryClick, onStartClick, showEntryScreen } from './entryScreens';
import { SHOW_LOGO_URL, SHOW_TITLE } from './showOverlay';

const BODY = `
<div id="entry-unsupported" hidden><p id="entry-unsupported-reason"></p></div>
<div id="entry-title" hidden><h1 id="entry-title-name"></h1><button id="entry-start"></button></div>
<div id="entry-camera-request" hidden></div>
<div id="entry-preparing" hidden></div>
<div id="entry-camera-error" hidden>
  <h2 id="entry-camera-error-title"></h2><p id="entry-camera-error-howto"></p>
  <button id="entry-retry"></button>
</div>`;

const byId = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const visibleIds = (): string[] =>
  [
    'entry-unsupported',
    'entry-title',
    'entry-camera-request',
    'entry-preparing',
    'entry-camera-error',
  ].filter((id) => !byId(id).hidden);

beforeEach(() => {
  document.body.innerHTML = BODY;
});

describe('entryScreens', () => {
  it('指定した画面だけを出す', () => {
    showEntryScreen({ kind: 'title' });
    showEntryScreen({ kind: 'camera-request' });
    expect(visibleIds()).toEqual(['entry-camera-request']);
  });

  it('カメラを許可したあとは準備中の画面に切り替える', () => {
    showEntryScreen({ kind: 'camera-request' });
    showEntryScreen({ kind: 'preparing' });
    expect(visibleIds()).toEqual(['entry-preparing']);
  });

  it('タイトルにロゴ画像を入れる（alt は SHOW_TITLE）', () => {
    showEntryScreen({ kind: 'title' });
    const img = byId('entry-title-name').querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe(SHOW_LOGO_URL);
    expect(img?.getAttribute('alt')).toBe(SHOW_TITLE);
  });

  it('非対応の理由を textContent で入れる（HTML は解釈しない）', () => {
    showEntryScreen({ kind: 'unsupported', reason: '<img src=x onerror=alert(1)>' });
    expect(byId('entry-unsupported-reason').textContent).toBe('<img src=x onerror=alert(1)>');
    expect(byId('entry-unsupported-reason').querySelector('img')).toBeNull();
  });

  it('カメラ不可の文言を差し込む', () => {
    showEntryScreen({ kind: 'camera-error', title: '題', howToFix: '直し方' });
    expect(byId('entry-camera-error-title').textContent).toBe('題');
    expect(byId('entry-camera-error-howto').textContent).toBe('直し方');
    expect(visibleIds()).toEqual(['entry-camera-error']);
  });

  it('hideEntryScreens で全部隠す', () => {
    showEntryScreen({ kind: 'title' });
    hideEntryScreens();
    expect(visibleIds()).toEqual([]);
  });

  it('「はじめる」「もう一度」のクリックでハンドラが呼ばれる', () => {
    const start = vi.fn();
    const retry = vi.fn();
    onStartClick(start);
    onRetryClick(retry);
    byId('entry-start').click();
    byId('entry-retry').click();
    expect(start).toHaveBeenCalledTimes(1);
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
