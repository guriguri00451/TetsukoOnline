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
  roleTabs: HTMLElement;
  rolePanel: HTMLElement;
  guestFields: HTMLElement;
  startButton: HTMLButtonElement;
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
    roleTabs: requireElement('preview-role'),
    rolePanel: requireElement('lobby-panel'),
    guestFields: requireElement('lobby-guest-fields'),
    startButton: requireElement<HTMLButtonElement>('lobby-start'),
    waiting: requireElement('lobby-waiting'),
    waitingText: requireElement('lobby-waiting-text'),
    cancelButton: requireElement<HTMLButtonElement>('lobby-cancel'),
    skipButton: requireElement<HTMLButtonElement>('lobby-skip'),
    flowers: requireElement('lobby-flowers'),
  };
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
 * 選択中の役割に合わせて入力欄の出し分けと開始ボタンの有効/無効を決める。
 * 司会は入力が無いので常に押せる（busy のときだけ止める）。ゲストは入力が正しいときだけ。
 * 戻り値の検証結果はゲスト用。司会のときは呼び出し側で使わない。
 */
export function syncLobbyForm(
  screen: LobbyScreen,
  isBusy: boolean,
  role: Role,
): GuestProfileResult {
  if (role === 'host') {
    screen.guestFields.hidden = true;
    screen.rolePanel.hidden = true;
    screen.startButton.disabled = isBusy;
    // 戻り値はゲスト用。司会では呼び出し側が使わないので検証せず空のプロフィールを返す
    return { ok: true, value: { name: '', title: '', intro: '' } };
  }
  const result = validateGuestProfile({
    name: screen.nameInput.value,
    title: screen.titleInput.value,
    intro: screen.introInput.value,
  });
  const isGuest = role === 'guest';
  screen.guestFields.hidden = !isGuest;
  // 司会のときパネルの中身は全部隠れるので、空の tabpanel が残らないようパネルごと隠す
  screen.rolePanel.hidden = !isGuest;
  // 表示は textContent のみ（入力由来ではない固定文だが、innerHTML は使わない方針）
  screen.errors.textContent = result.ok ? '' : result.errors.join('\n');
  screen.errors.hidden = result.ok;
  screen.startButton.disabled = isBusy || (isGuest && !result.ok);
  return result;
}

/**
 * tablist の矢印キー・Home・End の移動先。対象外のキーは null（既定動作を邪魔しない）。
 * 端では反対側へ回り込む（WAI-ARIA Tabs Pattern）。
 */
export function nextTabIndex(key: string, current: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
      return (current + 1) % count;
    case 'ArrowLeft':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
