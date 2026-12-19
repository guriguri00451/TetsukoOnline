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
    label: '髪型',
    groups: [{ key: 'hair', title: '髪型', choices: idChoices(HAIR_IDS, HAIR_LABELS) }],
  },
  {
    id: 'hairColor',
    label: '髪色',
    groups: [{ key: 'hairColor', title: '髪色', choices: paletteChoices(HAIR_COLORS) }],
  },
  {
    id: 'top',
    label: '服',
    groups: [{ key: 'top', title: '服', choices: idChoices(TOP_IDS, TOP_LABELS) }],
  },
  {
    id: 'topColor',
    label: '服の色',
    groups: [{ key: 'topColor', title: '服の色', choices: paletteChoices(TOP_COLORS) }],
  },
  {
    id: 'accessory',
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
    label: '体型',
    groups: [
      { key: 'build', title: '体型', choices: indexChoices(BUILD_LABELS) },
      { key: 'height', title: '背の高さ', choices: indexChoices(HEIGHT_LABELS) },
    ],
  },
  {
    id: 'skin',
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
  const optionButtons: {
    button: HTMLButtonElement;
    key: keyof GuestLook;
    value: string | number;
  }[] = [];
  const panels = new Map<string, HTMLElement>();

  function refreshSelection(): void {
    for (const { button, key, value } of optionButtons) {
      const isSelected = look[key] === value;
      button.setAttribute('aria-pressed', String(isSelected));
      button.classList.toggle('is-selected', isSelected);
    }
  }

  function showCategory(categoryId: string): void {
    activeCategoryId = categoryId;
    for (const [id, button] of tabButtons) {
      const isActive = id === categoryId;
      button.setAttribute('aria-selected', String(isActive));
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

  function buildGroup(group: Group): HTMLElement {
    const section = createElement('div', 'look-group');
    const title = createElement('div', 'look-group-title');
    title.textContent = group.title;
    const list = createElement('div', group.choices[0]?.hex ? 'look-swatches' : 'look-options');
    for (const choice of group.choices) {
      const button = createElement('button', choice.hex ? 'look-swatch' : 'look-option');
      button.type = 'button';
      button.setAttribute('aria-label', choice.label);
      button.title = choice.label;
      if (choice.hex) {
        button.style.backgroundColor = choice.hex;
      } else {
        button.textContent = choice.label;
      }
      button.addEventListener('click', () => choose(group.key, choice.value));
      optionButtons.push({ button, key: group.key, value: choice.value });
      list.append(button);
    }
    section.append(title, list);
    return section;
  }

  for (const category of CATEGORIES) {
    const tab = createElement('button', 'look-tab');
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.textContent = category.label;
    tab.addEventListener('click', () => showCategory(category.id));
    tabButtons.set(category.id, tab);
    tabBar.append(tab);

    const panel = createElement('div', 'look-panel');
    panel.setAttribute('role', 'tabpanel');
    panel.append(...category.groups.map(buildGroup));
    panels.set(category.id, panel);
    body.append(panel);
  }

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
