// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GUEST_LOOK, HAIR_COLORS, guestLookSchema, type GuestLook } from '@tetsuko/shared';
import { mountLookEditor } from './lookEditor';

let root: HTMLElement;

function findButton(text: string): HTMLButtonElement {
  const labelOf = (b: HTMLElement) =>
    b.querySelector('.look-tab-label')?.textContent ?? b.textContent;
  const button = [...root.querySelectorAll('button')].find((b) => labelOf(b) === text);
  if (!button) throw new Error(`button "${text}" not found`);
  return button;
}

/** プルダウン（aria-label がグループ名）で、ラベルが label を含む選択肢を選ぶ */
function choose(groupTitle: string, label: string): void {
  const select = root.querySelector<HTMLSelectElement>(`select[aria-label="${groupTitle}"]`)!;
  const index = [...select.options].findIndex((o) => o.textContent?.endsWith(label));
  if (index < 0) throw new Error(`option "${label}" not found in "${groupTitle}"`);
  select.selectedIndex = index;
  select.dispatchEvent(new Event('change'));
}

function swatch(groupTitle: string, label: string): HTMLButtonElement {
  const button = root.querySelector<HTMLButtonElement>(
    `[aria-label="${groupTitle}"] button[aria-label="${label}"]`,
  );
  if (!button) throw new Error(`swatch "${label}" not found in "${groupTitle}"`);
  return button;
}

beforeEach(() => {
  document.body.innerHTML = '<div id="look-editor"></div>';
  root = document.getElementById('look-editor')!;
});

describe('mountLookEditor', () => {
  it('calls onChange once with the new look when an option is chosen', () => {
    const onChange = vi.fn();
    mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange });

    choose('髪型', 'アフロ');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_GUEST_LOOK, hair: 'afro' });
  });

  it('getLook reflects the selection', () => {
    const editor = mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange: () => {} });
    choose('髪型', 'アフロ');
    expect(editor.getLook().hair).toBe('afro');
  });

  it('puts the chosen hand accessory into the look passed to onChange', () => {
    const onChange = vi.fn();
    mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange });

    choose('手に持つもの', 'マイク');

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_GUEST_LOOK, handAcc: 'mic' });
  });

  it('does not call onChange when the selected option is chosen again', () => {
    const onChange = vi.fn();
    mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange });
    choose('髪型', 'ふつう');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('renders color groups as swatch buttons, one per color', () => {
    mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange: () => {} });
    const swatches = root.querySelectorAll('[aria-label="髪色"] button.look-swatch');
    expect(swatches).toHaveLength(HAIR_COLORS.length);
  });

  it('calls onChange with the clicked color value', () => {
    const onChange = vi.fn();
    mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange });

    swatch('髪色', '金').click();

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_GUEST_LOOK, hairColor: 4 });
  });

  it('moves aria-pressed to the clicked swatch', () => {
    mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange: () => {} });
    const target = swatch('髪色', '金');
    expect(target.getAttribute('aria-pressed')).toBe('false');

    target.click();

    const pressed = root.querySelectorAll('[aria-label="髪色"] [aria-pressed="true"]');
    expect([...pressed]).toEqual([target]);
  });

  it('keeps non-color groups as <select>', () => {
    mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange: () => {} });
    expect(root.querySelector('select[aria-label="髪型"]')).not.toBeNull();
    expect(root.querySelector('select[aria-label="髪色"]')).toBeNull();
  });

  it('shows only the active category panel', () => {
    mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange: () => {} });
    const visiblePanels = () =>
      [...root.querySelectorAll<HTMLElement>('.look-panel')].filter((p) => !p.hidden);
    expect(visiblePanels()).toHaveLength(1);
    findButton('服').click();
    expect(visiblePanels()).toHaveLength(1);
    expect(visiblePanels()[0]!.textContent).toContain('Tシャツ');
  });

  it('おまかせ changes categories and the result passes the schema', () => {
    const onChange = vi.fn();
    // 毎回 0.99 → 各カテゴリの最後の選択肢
    const editor = mountLookEditor(root, {
      initial: DEFAULT_GUEST_LOOK,
      onChange,
      random: () => 0.99,
    });

    findButton('おまかせ').click();

    const look: GuestLook = editor.getLook();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(guestLookSchema.safeParse(look).success).toBe(true);
    const changedKeys = (Object.keys(look) as (keyof GuestLook)[]).filter(
      (key) => look[key] !== DEFAULT_GUEST_LOOK[key],
    );
    expect(changedKeys.length).toBeGreaterThanOrEqual(8);
  });

  it('setVisible toggles the root', () => {
    const editor = mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange: () => {} });
    editor.setVisible(false);
    expect(root.hidden).toBe(true);
    editor.setVisible(true);
    expect(root.hidden).toBe(false);
  });
});

describe('mountLookEditor tablist', () => {
  const tabs = (): HTMLButtonElement[] => [
    ...root.querySelectorAll<HTMLButtonElement>('[role=tab]'),
  ];
  const press = (key: string): void => {
    root
      .querySelector('[role=tablist]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  };
  const selectedIndex = (): number =>
    tabs().findIndex((t) => t.getAttribute('aria-selected') === 'true');
  const expectRoving = (): void => {
    tabs().forEach((tab, index) => {
      expect(tab.tabIndex).toBe(index === selectedIndex() ? 0 : -1);
    });
  };

  beforeEach(() => {
    mountLookEditor(root, { initial: DEFAULT_GUEST_LOOK, onChange: () => {} });
  });

  it('starts with only the selected tab in the tab order', () => {
    expect(selectedIndex()).toBe(0);
    expectRoving();
  });

  it('ArrowRight selects and focuses the next tab and updates tabindex', () => {
    press('ArrowRight');
    expect(selectedIndex()).toBe(1);
    expect(document.activeElement).toBe(tabs()[1]);
    expectRoving();
  });

  it('ArrowLeft on the first tab wraps to the last', () => {
    press('ArrowLeft');
    expect(selectedIndex()).toBe(tabs().length - 1);
    expectRoving();
  });

  it('ArrowRight on the last tab wraps to the first', () => {
    press('End');
    press('ArrowRight');
    expect(selectedIndex()).toBe(0);
  });

  it('End selects the last tab and Home selects the first', () => {
    press('End');
    expect(selectedIndex()).toBe(tabs().length - 1);
    expectRoving();
    press('Home');
    expect(selectedIndex()).toBe(0);
    expectRoving();
  });

  it('ignores other keys', () => {
    press('a');
    expect(selectedIndex()).toBe(0);
  });

  it('links each tab and panel with ids, aria-controls and aria-labelledby', () => {
    const panels = [...root.querySelectorAll<HTMLElement>('[role=tabpanel]')];
    expect(panels).toHaveLength(tabs().length);
    tabs().forEach((tab, index) => {
      expect(tab.id).not.toBe('');
      const panel = document.getElementById(tab.getAttribute('aria-controls')!);
      expect(panel).toBe(panels[index]);
      expect(panel!.getAttribute('aria-labelledby')).toBe(tab.id);
    });
  });

  it('shows only the panel of the selected tab', () => {
    press('ArrowRight');
    const panels = [...root.querySelectorAll<HTMLElement>('[role=tabpanel]')];
    expect(panels.map((p) => p.hidden)).toEqual(panels.map((_, i) => i !== 1));
  });
});
