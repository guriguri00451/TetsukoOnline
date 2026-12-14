import type { PeerMessage, Role } from '@tetsuko/shared';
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
  /** 未受信なら null */
  guestProfile: GuestProfile | null;
  /** 表示中のお題本文。お題トーク以外・未決定なら null */
  topicText: string | null;
  redrawsLeft: number;
}

export interface ShowOverlay {
  root: HTMLElement;
  clock: HTMLElement;
  segment: HTMLElement;
  opening: HTMLElement;
  openingTitle: HTMLElement;
  cue: HTMLElement;
  eyecatch: HTMLElement;
  topic: HTMLElement;
  topicText: HTMLElement;
  redrawButton: HTMLButtonElement;
  ending: HTMLElement;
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
    eyecatch: requireElement('show-eyecatch'),
    topic: requireElement('show-topic'),
    topicText: requireElement('show-topic-text'),
    redrawButton: requireElement<HTMLButtonElement>('show-redraw'),
    ending: requireElement('show-ending'),
  };
}

/** 引き直しボタンのコールバックを登録する。解除関数を返す */
export function onRedrawClick(overlay: ShowOverlay, callback: () => void): () => void {
  overlay.redrawButton.addEventListener('click', callback);
  return () => overlay.redrawButton.removeEventListener('click', callback);
}

/** 状態を受けて表示を出し分ける。文字は textContent だけで入れる（相手のプロフィールを含むため） */
export function renderShowOverlay(overlay: ShowOverlay, state: ShowOverlayState): void {
  const isHost = state.role === 'host';
  overlay.root.hidden = false;
  overlay.clock.textContent = formatRemaining(state.remainingMs);
  overlay.segment.textContent = state.label;

  overlay.opening.hidden = state.kind !== 'opening';
  overlay.openingTitle.textContent = SHOW_TITLE;
  // カンペはゲストに見せない
  overlay.cue.hidden = state.kind !== 'opening' || !isHost;
  overlay.cue.textContent = overlay.cue.hidden ? '' : buildCueText(state.guestProfile);

  overlay.eyecatch.hidden = state.kind !== 'eyecatch';
  overlay.eyecatch.textContent = state.kind === 'eyecatch' ? SHOW_TITLE : '';

  overlay.topic.hidden = state.kind !== 'topic';
  overlay.topicText.textContent = state.topicText ?? '';
  overlay.redrawButton.hidden = !isHost;
  overlay.redrawButton.disabled = state.redrawsLeft <= 0;

  overlay.ending.hidden = state.kind !== 'ending';
}

export function hideShowOverlay(overlay: ShowOverlay): void {
  overlay.root.hidden = true;
}
