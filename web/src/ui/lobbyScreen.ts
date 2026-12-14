import type { Role } from '@tetsuko/shared';

export type LobbyState = 'form' | 'waiting' | 'in-call';

// 司会の名前は固定（入力させない）。番組内の表示もこれを使う
export const HOST_NAME = '徹子';

export interface LobbyScreen {
  root: HTMLElement;
  form: HTMLFormElement;
  waiting: HTMLElement;
  waitingText: HTMLElement;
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
    waiting: requireElement('lobby-waiting'),
    waitingText: requireElement('lobby-waiting-text'),
    cancelButton: requireElement<HTMLButtonElement>('lobby-cancel'),
    skipButton: requireElement<HTMLButtonElement>('lobby-skip'),
  };
}

/** 押されたボタンの value を役割にする。想定外の値は null（DOM 改変などで来うる） */
export function parseLobbyRole(value: unknown): Role | null {
  return value === 'host' || value === 'guest' ? value : null;
}

/** 待っている相手は、自分と逆の役割の人 */
export function waitingMessage(role: Role): string {
  return role === 'host' ? 'ゲストを探しています…' : `${HOST_NAME}を探しています…`;
}

/** 3 状態のうち該当する要素だけを出す */
export function setLobbyState(screen: LobbyScreen, state: LobbyState): void {
  screen.root.hidden = state === 'in-call';
  screen.form.hidden = state !== 'form';
  screen.waiting.hidden = state !== 'waiting';
  screen.skipButton.hidden = state !== 'in-call';
}
