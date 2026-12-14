export type LobbyState = 'form' | 'waiting' | 'in-call';

export interface LobbyScreen {
  root: HTMLElement;
  form: HTMLFormElement;
  errors: HTMLElement;
  waiting: HTMLElement;
  cancelButton: HTMLButtonElement;
  skipButton: HTMLButtonElement;
}

function requireElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`#${id} が index.html に見つかりません`);
  return element as T;
}

export function getLobbyScreen(): LobbyScreen {
  return {
    root: requireElement('lobby'),
    form: requireElement<HTMLFormElement>('lobby-form'),
    errors: requireElement('lobby-errors'),
    waiting: requireElement('lobby-waiting'),
    cancelButton: requireElement<HTMLButtonElement>('lobby-cancel'),
    skipButton: requireElement<HTMLButtonElement>('lobby-skip'),
  };
}

/** 3 状態のうち該当する要素だけを出す。文言は index.html 側の textContent 相当の静的テキスト */
export function setLobbyState(screen: LobbyScreen, state: LobbyState): void {
  screen.root.hidden = state === 'in-call';
  screen.form.hidden = state !== 'form';
  screen.waiting.hidden = state !== 'waiting';
  screen.skipButton.hidden = state !== 'in-call';
}

/** エラー表示。ユーザー入力は含まれないが、方針として textContent のみ使う */
export function showLobbyErrors(screen: LobbyScreen, messages: readonly string[]): void {
  screen.errors.textContent = messages.join('\n');
  screen.errors.hidden = messages.length === 0;
}
