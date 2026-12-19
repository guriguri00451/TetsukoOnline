// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  hideConsent,
  setRecordingIndicator,
  showConsent,
  showConsentResult,
  showSaveScreen,
  updateConsent,
} from './recordScreens';

const BODY = `
<span id="record-indicator-main" hidden></span>
<div id="record-indicator" hidden>
  <span id="record-indicator-opening"></span>
</div>
<div id="consent" hidden>
  <p id="consent-status"></p>
  <div id="consent-buttons"><button id="consent-ok"></button><button id="consent-ng"></button></div>
</div>
<div id="consent-result" hidden></div>
<div id="save-screen" hidden>
  <h2 id="save-title"></h2>
  <a id="save-download"></a>
  <button id="save-requeue"></button>
  <button id="save-top"></button>
</div>`;

const byId = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

beforeEach(() => {
  document.body.innerHTML = BODY;
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  hideConsent();
  vi.useRealTimers();
});

describe('同意ダイアログ', () => {
  it('OK を押すと true で 1 回だけ呼ばれる（二重クリックでも）', () => {
    const onAnswer = vi.fn();
    showConsent({ onAnswer });
    byId('consent-ok').click();
    byId('consent-ok').click();
    byId('consent-ng').click();
    expect(onAnswer.mock.calls).toEqual([[true]]);
  });

  it('NG を押すと false で呼ばれる', () => {
    const onAnswer = vi.fn();
    showConsent({ onAnswer });
    byId('consent-ng').click();
    expect(onAnswer.mock.calls).toEqual([[false]]);
  });

  it('asking では残り秒数（切り上げ）を出す', () => {
    showConsent({ onAnswer: vi.fn() });
    updateConsent({ remainingMs: 9_001, stage: 'asking' });
    expect(byId('consent-status').textContent).toContain('10');
  });

  it('waiting-peer では待機文言に切り替えてボタンを隠す', () => {
    showConsent({ onAnswer: vi.fn() });
    updateConsent({ remainingMs: 5000, stage: 'waiting-peer' });
    expect(byId('consent-status').textContent).toBe('相手の回答を待っています');
    expect(byId('consent-buttons').hidden).toBe(true);
  });

  it('hideConsent で隠れ、以降のクリックは通らない', () => {
    const onAnswer = vi.fn();
    showConsent({ onAnswer });
    hideConsent();
    byId('consent-ok').click();
    expect(byId('consent').hidden).toBe(true);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('結果表示は 2 秒後に消える', () => {
    vi.useFakeTimers();
    showConsentResult(true);
    expect(byId('consent-result').textContent).toBe('収録します');
    vi.advanceTimersByTime(1999);
    expect(byId('consent-result').hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect(byId('consent-result').hidden).toBe(true);
  });

  it('収録しない結果の文言', () => {
    vi.useFakeTimers();
    showConsentResult(false);
    expect(byId('consent-result').textContent).toBe('今回は収録しません');
  });
});

describe('収録中表示', () => {
  it('収録していなければ全部隠す', () => {
    setRecordingIndicator({ isRecording: false, isOpening: true });
    expect(byId('record-indicator-main').hidden).toBe(true);
    expect(byId('record-indicator').hidden).toBe(true);
  });

  it('オープニング中だけ注意書きを出す', () => {
    setRecordingIndicator({ isRecording: true, isOpening: true });
    expect(byId('record-indicator-main').hidden).toBe(false);
    expect(byId('record-indicator').hidden).toBe(false);
    setRecordingIndicator({ isRecording: true, isOpening: false });
    expect(byId('record-indicator-main').hidden).toBe(false);
    expect(byId('record-indicator').hidden).toBe(true);
  });
});

describe('保存画面', () => {
  const blob = new Blob(['x']);

  it('トップへで "top" を返し、object URL を revoke する', async () => {
    const promise = showSaveScreen({ blob, fileName: 'a.webm', isPartial: false });
    expect((byId('save-download') as HTMLAnchorElement).download).toBe('a.webm');
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    byId('save-top').click();
    await expect(promise).resolves.toBe('top');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    expect(byId('save-screen').hidden).toBe(true);
  });

  it('途中終了なら待機に戻るで "requeue" を返す', async () => {
    const promise = showSaveScreen({ blob, fileName: 'a.webm', isPartial: true });
    byId('save-requeue').click();
    await expect(promise).resolves.toBe('requeue');
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('待機に戻るは isPartial のときだけ出る', () => {
    void showSaveScreen({ blob, fileName: 'a.webm', isPartial: false });
    expect(byId('save-requeue').hidden).toBe(true);
    void showSaveScreen({ blob, fileName: 'a.webm', isPartial: true });
    expect(byId('save-requeue').hidden).toBe(false);
  });

  it('完走と途中でタイトルが変わる', () => {
    void showSaveScreen({ blob, fileName: 'a.webm', isPartial: false });
    expect(byId('save-title').textContent).toBe('収録した動画');
    void showSaveScreen({ blob, fileName: 'a.webm', isPartial: true });
    expect(byId('save-title').textContent).toContain('途中で終わりました');
  });
});
