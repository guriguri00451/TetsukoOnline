// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { pickFlowerColors } from './flowerColors';
import { parseLobbyRole, setLobbyState, waitingMessage, type LobbyScreen } from './lobbyScreen';

describe('parseLobbyRole', () => {
  it.each(['host', 'guest'] as const)('returns %s as is', (role) => {
    expect(parseLobbyRole(role)).toBe(role);
  });

  it.each(['any', '', null, undefined])('returns null for %s', (value) => {
    expect(parseLobbyRole(value)).toBeNull();
  });
});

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
