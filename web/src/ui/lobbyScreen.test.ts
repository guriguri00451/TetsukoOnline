// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { pickFlowerColors } from './flowerColors';
import {
  nextTabIndex,
  setLobbyState,
  syncLobbyForm,
  waitingMessage,
  type LobbyScreen,
} from './lobbyScreen';
import * as lobbyForm from './lobbyForm';

describe('waitingMessage', () => {
  it('host waits for a guest', () => {
    expect(waitingMessage('host')).toBe('ゲストを探しています…');
  });

  it('guest waits for the fixed host name', () => {
    expect(waitingMessage('guest')).toBe('徹子を探しています…');
  });
});

describe('setLobbyState の花の飾り', () => {
  function buildScreen(): LobbyScreen {
    document.body.innerHTML = `
      <div id="lobby"><form id="lobby-form"></form><div id="lobby-waiting"></div>
      <button id="lobby-skip"></button>
      <div id="lobby-flowers"><span></span><span></span><span></span></div></div>`;
    const byId = (id: string) => document.getElementById(id) as HTMLElement;
    return {
      root: byId('lobby'),
      form: byId('lobby-form') as HTMLFormElement,
      waiting: byId('lobby-waiting'),
      skipButton: byId('lobby-skip') as HTMLButtonElement,
      flowers: byId('lobby-flowers'),
    } as LobbyScreen;
  }
  const colorsOf = (screen: LobbyScreen) =>
    Array.from(screen.flowers.children).map((petal) =>
      (petal as HTMLElement).style.getPropertyValue('--flower-color'),
    );

  it('待機画面を表示するたびに pickFlowerColors の結果が花の要素に反映される', () => {
    const screen = buildScreen();
    setLobbyState(screen, 'waiting', () => 0);
    expect(colorsOf(screen)).toEqual(pickFlowerColors(() => 0, 3));

    setLobbyState(screen, 'form', () => 0);
    setLobbyState(screen, 'waiting', () => 0.99);
    expect(colorsOf(screen)).toEqual(pickFlowerColors(() => 0.99, 3));
  });

  it('待機以外では花を隠す', () => {
    const screen = buildScreen();
    setLobbyState(screen, 'form');
    expect(screen.flowers.hidden).toBe(true);
  });
});

describe('syncLobbyForm の役割パネル', () => {
  function buildScreen(): LobbyScreen {
    document.body.innerHTML = `
      <div id="lobby-panel"><fieldset id="g"></fieldset></div>
      <input id="n" /><input id="t" /><input id="i" /><div id="e"></div><button id="s"></button>`;
    const byId = (id: string) => document.getElementById(id) as HTMLElement;
    return {
      rolePanel: byId('lobby-panel'),
      guestFields: byId('g'),
      nameInput: byId('n') as HTMLInputElement,
      titleInput: byId('t') as HTMLInputElement,
      introInput: byId('i') as HTMLInputElement,
      errors: byId('e'),
      startButton: byId('s') as HTMLButtonElement,
    } as LobbyScreen;
  }

  it('司会のときはパネルごと隠す', () => {
    const screen = buildScreen();
    syncLobbyForm(screen, false, 'host');
    expect(screen.rolePanel.hidden).toBe(true);
  });

  it('司会のときは validateGuestProfile を呼ばない', () => {
    const spy = vi.spyOn(lobbyForm, 'validateGuestProfile');
    syncLobbyForm(buildScreen(), false, 'host');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('ゲストのときはパネルを出す', () => {
    const screen = buildScreen();
    syncLobbyForm(screen, false, 'host');
    syncLobbyForm(screen, false, 'guest');
    expect(screen.rolePanel.hidden).toBe(false);
  });
});

describe('nextTabIndex', () => {
  it.each([
    ['ArrowRight', 0, 2, 1],
    ['ArrowRight', 1, 2, 0],
    ['ArrowLeft', 1, 2, 0],
    ['ArrowLeft', 0, 2, 1],
    ['Home', 1, 2, 0],
    ['End', 0, 2, 1],
  ])('%s（現在 %i / %i 個）は %i に移る', (key, current, count, expected) => {
    expect(nextTabIndex(key, current, count)).toBe(expected);
  });

  it('対象外のキーは null', () => {
    expect(nextTabIndex('a', 0, 2)).toBeNull();
  });
});
