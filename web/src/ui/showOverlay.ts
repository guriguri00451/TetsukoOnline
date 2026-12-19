import type { PeerMessage, Role } from '@tetsuko/shared';
import { CAPTION_COLORS } from './captionStyle';
import type { Caption } from '../show/script';
import type { SegmentKind } from '../show/timeline';

// 仮の番組名・ロゴ。差し替えはここ 1 か所
export const SHOW_TITLE = '徹子の部屋オンライン';

export type GuestProfile = Pick<
  Extract<PeerMessage, { type: 'guest:profile' }>,
  'name' | 'title' | 'intro'
>;

export interface ShowOverlayState {
  kind: SegmentKind;
  label: string;
  remainingMs: number;
  role: Role;
  /** 開発用スキップボタンを出すか */
  canSkip: boolean;
  /** 未受信なら null */
  guestProfile: GuestProfile | null;
  /** 決まったお題の本文。お題トーク以外・選択中なら null */
  topicText: string | null;
  /** 選択中の 4 択。選択中でなければ空 */
  topicChoices: readonly { id: string; text: string }[];
  choiceRemainingMs: number;
  /** いま出す字幕。台本のない区間は null */
  caption: Caption | null;
}

export interface ShowOverlay {
  root: HTMLElement;
  clock: HTMLElement;
  segment: HTMLElement;
  opening: HTMLElement;
  openingTitle: HTMLElement;
  cue: HTMLElement;
  topic: HTMLElement;
  topicText: HTMLElement;
  skipButton: HTMLButtonElement;
  choices: HTMLElement;
  choicePrompt: HTMLElement;
  choiceList: HTMLElement;
  ending: HTMLElement;
  caption: HTMLElement;
}

/**
 * 残り時間用の m:ss。端数は切り上げる（残り 0.5 秒は「0:01」。表示が 0:00 になるのは本当に終わったときだけ）。
 * 負値・NaN は 0 扱い。
 */
export function formatRemaining(remainingMs: number): string {
  const totalSeconds = Number.isFinite(remainingMs)
    ? Math.ceil(Math.max(0, remainingMs) / 1000)
    : 0;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export const CUE_WAITING_TEXT = 'ゲスト情報を受信中…';

/** 司会が読み上げるカンペ。空欄の項目は文から省く */
export function buildCueText(profile: GuestProfile | null): string {
  if (!profile) return CUE_WAITING_TEXT;
  const name = profile.name.trim();
  const title = profile.title.trim();
  const intro = profile.intro.trim();
  const guest = title ? `${title}の${name}さん` : `${name}さん`;
  return `本日のゲストは、${guest}。${intro}`;
}

function requireElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`#${id} が index.html に見つかりません`);
  return element as T;
}

export function getShowOverlay(): ShowOverlay {
  return {
    root: requireElement('show'),
    clock: requireElement('show-clock'),
    segment: requireElement('show-segment'),
    opening: requireElement('show-opening'),
    openingTitle: requireElement('show-opening-title'),
    cue: requireElement('show-cue'),
    topic: requireElement('show-topic'),
    topicText: requireElement('show-topic-text'),
    skipButton: requireElement<HTMLButtonElement>('show-skip'),
    choices: requireElement('show-topic-choices'),
    choicePrompt: requireElement('show-choice-prompt'),
    choiceList: requireElement('show-choice-list'),
    ending: requireElement('show-ending'),
    caption: requireElement('show-caption'),
  };
}

/** 4 択ボタンの選択を受け取る。ボタンは描画のたびに作り直すので、親要素で受ける。解除関数を返す */
export function onTopicChoose(
  overlay: ShowOverlay,
  callback: (topicId: string) => void,
): () => void {
  const listener = (event: Event): void => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>(
      'button[data-topic-id]',
    );
    if (button && !button.disabled) callback(button.dataset.topicId ?? '');
  };
  overlay.choiceList.addEventListener('click', listener);
  return () => overlay.choiceList.removeEventListener('click', listener);
}

/** 開発用スキップボタンのコールバックを登録する。解除関数を返す */
export function onSkipClick(overlay: ShowOverlay, callback: () => void): () => void {
  overlay.skipButton.addEventListener('click', callback);
  return () => overlay.skipButton.removeEventListener('click', callback);
}

function renderChoices(overlay: ShowOverlay, state: ShowOverlayState): void {
  const isChoosing = state.topicChoices.length > 0;
  overlay.choices.hidden = !isChoosing;
  if (!isChoosing) {
    overlay.choiceList.replaceChildren();
    delete overlay.choiceList.dataset.key;
    return;
  }
  const isHost = state.role === 'host';
  const seconds = Math.ceil(Math.max(0, state.choiceRemainingMs) / 1000);
  overlay.choicePrompt.textContent = isHost
    ? `お題を選んでください（あと ${seconds} 秒）`
    : `司会がお題を選んでいます（あと ${seconds} 秒）`;

  // 毎フレーム呼ばれるので、候補が変わったときだけボタンを作り直す（押下中に消えないように）
  const key = state.topicChoices.map((choice) => choice.id).join('\n');
  if (overlay.choiceList.dataset.key !== key) {
    overlay.choiceList.dataset.key = key;
    overlay.choiceList.replaceChildren(
      ...state.topicChoices.map((choice) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.topicId = choice.id;
        button.textContent = choice.text;
        return button;
      }),
    );
  }
  // 選べるのは司会だけ。ゲストには候補を見せるだけ
  for (const button of overlay.choiceList.querySelectorAll('button')) {
    button.disabled = !isHost;
  }
}

/** 状態を受けて表示を出し分ける。文字は textContent だけで入れる（相手のプロフィールを含むため） */
export function renderShowOverlay(overlay: ShowOverlay, state: ShowOverlayState): void {
  const isHost = state.role === 'host';
  overlay.root.hidden = false;
  overlay.clock.textContent = formatRemaining(state.remainingMs);
  overlay.segment.textContent = state.label;
  overlay.skipButton.hidden = !state.canSkip;

  overlay.opening.hidden = state.kind !== 'opening';
  overlay.openingTitle.textContent = SHOW_TITLE;
  // カンペはゲストに見せない
  overlay.cue.hidden = state.kind !== 'opening' || !isHost;
  overlay.cue.textContent = overlay.cue.hidden ? '' : buildCueText(state.guestProfile);

  overlay.topic.hidden = state.topicText === null;
  overlay.topicText.textContent = state.topicText ?? '';
  renderChoices(overlay, state);

  overlay.ending.hidden = state.kind !== 'ending';

  renderCaption(overlay, state.caption);
}

/** 行ごとに span を作り、帯を文字幅ぴったりにする。textContent だけで入れる（紹介文は相手の入力） */
function renderCaption(overlay: ShowOverlay, caption: Caption | null): void {
  const key = caption ? `${caption.speaker}\n${caption.rows.join('\n')}` : '';
  if (overlay.caption.dataset.key === key) return;
  overlay.caption.dataset.key = key;
  overlay.caption.hidden = caption === null;
  overlay.caption.replaceChildren(
    ...(caption?.rows ?? []).map((row) => {
      const element = document.createElement('span');
      element.textContent = row;
      element.style.color = CAPTION_COLORS[caption?.speaker ?? 'narration'];
      return element;
    }),
  );
}

export function hideShowOverlay(overlay: ShowOverlay): void {
  overlay.root.hidden = true;
}
