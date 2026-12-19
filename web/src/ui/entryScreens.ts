import type { CameraErrorDescription } from '../app/cameraError';
import { createShowLogoElement } from './showOverlay';

export type EntryScreen =
  | { kind: 'unsupported'; reason: string }
  | { kind: 'title' }
  | { kind: 'camera-request' }
  | { kind: 'preparing' }
  | ({ kind: 'camera-error' } & CameraErrorDescription);

type EntryKind = EntryScreen['kind'];

const SCREEN_IDS: Record<EntryKind, string> = {
  unsupported: 'entry-unsupported',
  title: 'entry-title',
  'camera-request': 'entry-camera-request',
  preparing: 'entry-preparing',
  'camera-error': 'entry-camera-error',
};

function requireElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`#${id} が index.html に見つかりません`);
  return element as T;
}

export function hideEntryScreens(): void {
  for (const id of Object.values(SCREEN_IDS)) requireElement(id).hidden = true;
}

/** 入口の画面のうち指定のものだけを出す。差し込む文言はすべて textContent（HTML として解釈させない） */
export function showEntryScreen(screen: EntryScreen): void {
  hideEntryScreens();
  switch (screen.kind) {
    case 'unsupported':
      requireElement('entry-unsupported-reason').textContent = screen.reason;
      break;
    case 'title':
      requireElement('entry-title-name').replaceChildren(createShowLogoElement('entry-title-logo'));
      break;
    case 'camera-error':
      requireElement('entry-camera-error-title').textContent = screen.title;
      requireElement('entry-camera-error-howto').textContent = screen.howToFix;
      break;
    case 'camera-request':
    case 'preparing':
      break;
  }
  requireElement(SCREEN_IDS[screen.kind]).hidden = false;
}

export function onStartClick(handler: () => void): void {
  requireElement('entry-start').addEventListener('click', handler);
}

export function onRetryClick(handler: () => void): void {
  requireElement('entry-retry').addEventListener('click', handler);
}
