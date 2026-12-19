import {
  BUILD_LABELS,
  EAR_ACC_IDS,
  EAR_ACC_LABELS,
  FACE_ACC_IDS,
  FACE_ACC_LABELS,
  HAIR_COLORS,
  HAIR_IDS,
  HAIR_LABELS,
  HAND_ACC_IDS,
  HAND_ACC_LABELS,
  HEAD_ACC_IDS,
  HEAD_ACC_LABELS,
  HEIGHT_LABELS,
  SKIN_COLORS,
  TOP_COLORS,
  TOP_IDS,
  TOP_LABELS,
  randomGuestLook,
  type GuestLook,
  type PaletteColor,
} from '@tetsuko/shared';

export interface LookEditorOptions {
  initial: GuestLook;
  onChange: (look: GuestLook) => void;
  /** テストで固定できるよう注入。既定は Math.random */
  random?: () => number;
}

export interface LookEditor {
  setVisible(isVisible: boolean): void;
  getLook(): GuestLook;
}

interface Choice {
  value: string | number;
  label: string;
  /** 色見本のとき。無ければ文字のボタン */
  hex?: string;
}

interface Group {
  key: keyof GuestLook;
  title: string;
  choices: Choice[];
}

interface Category {
  id: string;
  label: string;
  /** タブに添える絵文字。文字だけだと何のタブか見分けにくいので */
  icon: string;
  groups: Group[];
}

const NONE_LABEL = 'なし';

function idChoices<T extends string>(ids: readonly T[], labels: Record<T, string>): Choice[] {
  return ids.map((id) => ({ value: id, label: labels[id] }));
}

function accessoryChoices<T extends string>(
  ids: readonly T[],
  labels: Record<T, string>,
): Choice[] {
  return [{ value: 'none', label: NONE_LABEL }, ...idChoices(ids, labels)];
}

function paletteChoices(palette: readonly PaletteColor[]): Choice[] {
  return palette.map((color, index) => ({ value: index, label: color.label, hex: color.hex }));
}

function indexChoices(labels: readonly string[]): Choice[] {
  return labels.map((label, index) => ({ value: index, label }));
}

const CATEGORIES: readonly Category[] = [
  {
    id: 'hair',
    icon: '💇',
    label: '髪型',
    groups: [{ key: 'hair', title: '髪型', choices: idChoices(HAIR_IDS, HAIR_LABELS) }],
  },
  {
    id: 'hairColor',
    icon: '🎨',
    label: '髪色',
    groups: [{ key: 'hairColor', title: '髪色', choices: paletteChoices(HAIR_COLORS) }],
  },
  {
    id: 'top',
    icon: '👕',
    label: '服',
    groups: [{ key: 'top', title: '服', choices: idChoices(TOP_IDS, TOP_LABELS) }],
  },
  {
    id: 'topColor',
    icon: '🌈',
    label: '服の色',
    groups: [{ key: 'topColor', title: '服の色', choices: paletteChoices(TOP_COLORS) }],
  },
  {
    id: 'accessory',
    icon: '👓',
    label: 'アクセサリー',
    groups: [
      {
        key: 'headAcc',
        title: '帽子など',
        choices: accessoryChoices(HEAD_ACC_IDS, HEAD_ACC_LABELS),
      },
      { key: 'faceAcc', title: 'メガネ', choices: accessoryChoices(FACE_ACC_IDS, FACE_ACC_LABELS) },
      {
        key: 'earAcc',
        title: 'イヤリング',
        choices: accessoryChoices(EAR_ACC_IDS, EAR_ACC_LABELS),
      },
      {
        key: 'handAcc',
        title: '手に持つもの',
        choices: accessoryChoices(HAND_ACC_IDS, HAND_ACC_LABELS),
      },
    ],
  },
  {
    id: 'body',
    icon: '🧍',
    label: '体型',
    groups: [
      { key: 'build', title: '体型', choices: indexChoices(BUILD_LABELS) },
      { key: 'height', title: '背の高さ', choices: indexChoices(HEIGHT_LABELS) },
    ],
  },
  {
    id: 'skin',
    icon: '🖐️',
    label: '肌',
    groups: [{ key: 'skin', title: '肌の色', choices: paletteChoices(SKIN_COLORS) }],
  },
];

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  return element;
}

export function mountLookEditor(root: HTMLElement, options: LookEditorOptions): LookEditor {
  const random = options.random ?? Math.random;
  let look: GuestLook = { ...options.initial };
  let activeCategoryId = CATEGORIES[0]!.id;

  const tabBar = createElement('div', 'look-tabs');
  tabBar.setAttribute('role', 'tablist');
  const body = createElement('div', 'look-body');
  const randomButton = createElement('button', 'look-random');
  randomButton.type = 'button';
  randomButton.textContent = 'おまかせ';
  root.replaceChildren(tabBar, body, randomButton);

  const tabButtons = new Map<string, HTMLButtonElement>();
  const panels = new Map<string, HTMLElement>();
  // グループごとの「現在値を画面に反映する」関数。select とスウォッチの差をここで吸収する
  const selectionRefreshers: (() => void)[] = [];

  function refreshSelection(): void {
    for (const refresh of selectionRefreshers) refresh();
  }

  function showCategory(categoryId: string): void {
    activeCategoryId = categoryId;
    for (const [id, button] of tabButtons) {
      const isActive = id === categoryId;
      button.setAttribute('aria-selected', String(isActive));
      // roving tabindex：Tab で入れるのは選択中のタブだけ。他は矢印キーで移る
      button.tabIndex = isActive ? 0 : -1;
      button.classList.toggle('is-active', isActive);
    }
    for (const [id, panel] of panels) panel.hidden = id !== categoryId;
  }

  function choose(key: keyof GuestLook, value: string | number): void {
    if (look[key] === value) return;
    look = { ...look, [key]: value };
    refreshSelection();
    options.onChange({ ...look });
  }

  // 色は macOS/iOS の <select> だと option の文字色が効かず現在色も見えないため、丸ボタンで並べる
  function buildSwatches(group: Group): HTMLElement {
    const list = createElement('div', 'look-swatches');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', group.title);
    const buttons = group.choices.map((choice) => {
      const button = createElement('button', 'look-swatch');
      button.type = 'button';
      button.style.backgroundColor = choice.hex ?? '';
      button.setAttribute('aria-label', choice.label);
      button.title = choice.label;
      button.addEventListener('click', () => choose(group.key, choice.value));
      return button;
    });
    list.append(...buttons);
    selectionRefreshers.push(() => {
      group.choices.forEach((choice, index) => {
        const isSelected = choice.value === look[group.key];
        buttons[index]!.setAttribute('aria-pressed', String(isSelected));
        buttons[index]!.classList.toggle('is-selected', isSelected);
      });
    });
    return list;
  }

  function buildSelect(group: Group): HTMLSelectElement {
    const select = createElement('select', 'look-select');
    select.setAttribute('aria-label', group.title);
    for (const choice of group.choices) {
      const option = createElement('option');
      option.textContent = choice.label;
      select.append(option);
    }
    select.addEventListener('change', () => {
      const choice = group.choices[select.selectedIndex];
      if (choice) choose(group.key, choice.value);
    });
    selectionRefreshers.push(() => {
      // option の value は文字列なので、選択肢の添字で現在値と突き合わせる
      select.selectedIndex = Math.max(
        0,
        group.choices.findIndex((choice) => choice.value === look[group.key]),
      );
    });
    return select;
  }

  function buildGroup(group: Group): HTMLElement {
    const section = createElement('div', 'look-group');
    const title = createElement('div', 'look-group-title');
    title.textContent = group.title;
    const isColorGroup = group.choices.some((choice) => choice.hex);
    section.append(title, isColorGroup ? buildSwatches(group) : buildSelect(group));
    return section;
  }

  for (const category of CATEGORIES) {
    const tab = createElement('button', 'look-tab');
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.id = `look-tab-${category.id}`;
    tab.setAttribute('aria-controls', `look-panel-${category.id}`);
    const icon = createElement('span', 'look-tab-icon');
    icon.textContent = category.icon;
    icon.setAttribute('aria-hidden', 'true');
    const label = createElement('span', 'look-tab-label');
    label.textContent = category.label;
    tab.append(icon, label);
    tab.addEventListener('click', () => showCategory(category.id));
    tabButtons.set(category.id, tab);
    tabBar.append(tab);

    const panel = createElement('div', 'look-panel');
    panel.setAttribute('role', 'tabpanel');
    panel.id = `look-panel-${category.id}`;
    panel.setAttribute('aria-labelledby', `look-tab-${category.id}`);
    panel.append(...category.groups.map(buildGroup));
    panels.set(category.id, panel);
    body.append(panel);
  }

  // WAI-ARIA Tabs Pattern の自動選択方式：矢印で移動先にフォーカスして同時に選択する
  tabBar.addEventListener('keydown', (event) => {
    const ids = CATEGORIES.map((category) => category.id);
    const current = ids.indexOf(activeCategoryId);
    let next: number;
    if (event.key === 'ArrowRight') next = (current + 1) % ids.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    else return;
    event.preventDefault();
    const nextId = ids[next]!;
    showCategory(nextId);
    tabButtons.get(nextId)?.focus();
  });

  randomButton.addEventListener('click', () => {
    look = randomGuestLook(random);
    refreshSelection();
    options.onChange({ ...look });
  });

  showCategory(activeCategoryId);
  refreshSelection();

  return {
    setVisible(isVisible) {
      root.hidden = !isVisible;
    },
    getLook: () => ({ ...look }),
  };
}
