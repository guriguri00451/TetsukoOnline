export type ConsentStage = 'asking' | 'waiting-peer';
export type SaveChoice = 'top' | 'requeue';

export const CONSENT_RESULT_DURATION_MS = 2000;

export const SAVE_TITLE_COMPLETE = '収録した動画';
export const SAVE_TITLE_PARTIAL = '番組が途中で終わりました（途中まで保存できます）';

function requireElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`#${id} が index.html に見つかりません`);
  return element as T;
}

let resultTimer: ReturnType<typeof setTimeout> | null = null;
let consentAbort: AbortController | null = null;

function clearResultTimer(): void {
  if (resultTimer !== null) clearTimeout(resultTimer);
  resultTimer = null;
}

/** 同意ダイアログを出す。OK/NG は最初の 1 回だけ通す（連打・二重クリックで二重送信しない） */
export function showConsent(options: { onAnswer: (accepted: boolean) => void }): void {
  const dialog = requireElement('consent');
  const okButton = requireElement<HTMLButtonElement>('consent-ok');
  const ngButton = requireElement<HTMLButtonElement>('consent-ng');
  consentAbort?.abort();
  const abort = new AbortController();
  consentAbort = abort;

  let isAnswered = false;
  const answer = (accepted: boolean): void => {
    if (isAnswered) return;
    isAnswered = true;
    okButton.disabled = true;
    ngButton.disabled = true;
    options.onAnswer(accepted);
  };
  okButton.disabled = false;
  ngButton.disabled = false;
  okButton.addEventListener('click', () => answer(true), { signal: abort.signal });
  ngButton.addEventListener('click', () => answer(false), { signal: abort.signal });

  requireElement('consent-buttons').hidden = false;
  requireElement('consent-status').textContent = '';
  dialog.hidden = false;
}

export function updateConsent(state: { remainingMs: number; stage: ConsentStage }): void {
  const isAsking = state.stage === 'asking';
  const seconds = Math.ceil(
    Math.max(0, Number.isFinite(state.remainingMs) ? state.remainingMs : 0) / 1000,
  );
  requireElement('consent-buttons').hidden = !isAsking;
  requireElement('consent-status').textContent = isAsking
    ? `回答まで あと ${seconds} 秒`
    : '相手の回答を待っています';
}

export function hideConsent(): void {
  consentAbort?.abort();
  consentAbort = null;
  requireElement('consent').hidden = true;
}

/** 結果を 2 秒ほど出して自動で消す。続けて呼ばれたら前のタイマーは破棄する */
export function showConsentResult(isRecording: boolean): void {
  const element = requireElement('consent-result');
  element.textContent = isRecording ? '収録します' : '今回は収録しません';
  element.hidden = false;
  clearResultTimer();
  resultTimer = setTimeout(() => {
    resultTimer = null;
    element.hidden = true;
  }, CONSENT_RESULT_DURATION_MS);
}

export function setRecordingIndicator(state: { isRecording: boolean; isOpening: boolean }): void {
  // 「収録中」は番組の状態表示（#show-status）に同居し、注意書きだけ別枠で出す
  requireElement('record-indicator-main').hidden = !state.isRecording;
  requireElement('record-indicator').hidden = !(state.isRecording && state.isOpening);
}

/**
 * 保存画面を出し、ボタンで選ばれた行き先を返す。閉じるときに object URL を revoke する
 * （revoke 後は動画を保存できなくなるので、画面を閉じるまでは revoke しない）。
 */
export function showSaveScreen(options: {
  blob: Blob;
  fileName: string;
  isPartial: boolean;
}): Promise<SaveChoice> {
  const screen = requireElement('save-screen');
  const download = requireElement<HTMLAnchorElement>('save-download');
  const requeueButton = requireElement<HTMLButtonElement>('save-requeue');
  const topButton = requireElement<HTMLButtonElement>('save-top');

  const url = URL.createObjectURL(options.blob);
  download.href = url;
  download.download = options.fileName;
  requireElement('save-title').textContent = options.isPartial
    ? SAVE_TITLE_PARTIAL
    : SAVE_TITLE_COMPLETE;
  requeueButton.hidden = !options.isPartial;
  screen.hidden = false;

  return new Promise<SaveChoice>((resolve) => {
    const abort = new AbortController();
    const close = (choice: SaveChoice): void => {
      abort.abort();
      screen.hidden = true;
      download.removeAttribute('href');
      URL.revokeObjectURL(url);
      resolve(choice);
    };
    requeueButton.addEventListener('click', () => close('requeue'), { signal: abort.signal });
    topButton.addEventListener('click', () => close('top'), { signal: abort.signal });
  });
}
