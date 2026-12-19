import type { Role } from '@tetsuko/shared';
import { pickFlowerColors } from './flowerColors';
import { validateGuestProfile, type GuestProfileResult } from './lobbyForm';

export type LobbyState = 'form' | 'waiting' | 'in-call';

// 司会の名前は固定（入力させない）。番組内の表示もこれを使う
export const HOST_NAME = '徹子';

export interface LobbyScreen {
  root: HTMLElement;
  form: HTMLFormElement;
  nameInput: HTMLInputElement;
  titleInput: HTMLInputElement;
  introInput: HTMLInputElement;
  errors: HTMLElement;
  hostButton: HTMLButtonElement;
  guestButton: HTMLButtonElement;
  waiting: HTMLElement;
  waitingText: HTMLElement;
  cancelButton: HTMLButtonElement;
  skipButton: HTMLButtonElement;
  flowers: HTMLElement;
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
    nameInput: requireElement<HTMLInputElement>('lobby-name'),
    titleInput: requireElement<HTMLInputElement>('lobby-title'),
    introInput: requireElement<HTMLInputElement>('lobby-intro'),
    errors: requireElement('lobby-errors'),
    hostButton: requireElement<HTMLButtonElement>('lobby-host'),
    guestButton: requireElement<HTMLButtonElement>('lobby-guest'),
    waiting: requireElement('lobby-waiting'),
    waitingText: requireElement('lobby-waiting-text'),
    cancelButton: requireElement<HTMLButtonElement>('lobby-cancel'),
    skipButton: requireElement<HTMLButtonElement>('lobby-skip'),
    flowers: requireElement('lobby-flowers'),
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

/**
 * 3 状態のうち該当する要素だけを出す。
 * 待機画面を出すたびに花の色を引き直す（random はテストで固定するための引数）。
 */
export function setLobbyState(
  screen: LobbyScreen,
  state: LobbyState,
  random: () => number = Math.random,
): void {
  if (state === 'waiting') {
    const petals = Array.from(screen.flowers.children) as HTMLElement[];
    pickFlowerColors(random, petals.length).forEach((color, index) => {
      petals[index]?.style.setProperty('--flower-color', color);
    });
  }
  screen.flowers.hidden = state !== 'waiting';
  screen.root.hidden = state === 'in-call';
  screen.form.hidden = state !== 'form';
  screen.waiting.hidden = state !== 'waiting';
  screen.skipButton.hidden = state !== 'in-call';
}

/**
 * 入力欄を検証し、結果をエラー表示とボタンの有効/無効に反映する。
 * 司会ボタンは入力に関係なく押せる（busy のときだけ止める）。
 */
export function syncLobbyForm(screen: LobbyScreen, isBusy: boolean): GuestProfileResult {
  const result = validateGuestProfile({
    name: screen.nameInput.value,
    title: screen.titleInput.value,
    intro: screen.introInput.value,
  });
  // 表示は textContent のみ（入力由来ではない固定文だが、innerHTML は使わない方針）
  screen.errors.textContent = result.ok ? '' : result.errors.join('\n');
  screen.errors.hidden = result.ok;
  screen.hostButton.disabled = isBusy;
  screen.guestButton.disabled = isBusy || !result.ok;
  return result;
}
