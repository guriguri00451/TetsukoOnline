import type { Role } from '@tetsuko/shared';
import { buildJoinUrl } from '../net/sessionParam';
import type { SessionStatus } from './spectatorView';

export type QrSeatView = 'available' | 'joined';

export interface QrPanelState {
  isVisible: boolean;
  host: QrSeatView;
  guest: QrSeatView;
}

/**
 * 待機画面の QR をどう出すか。
 * - 番組が映っている間（司会・ゲストとも paired）は隠す。待機に戻ったらまた出す
 * - 片方が待機に入ったら、その QR は「参加済み」にする（もう一度読まれて 2 人目エラーになるのを防ぐ）
 * - まだ session-status が届いていない（サーバに未接続）間は出さない
 */
export function describeQrPanel(status: SessionStatus | null): QrPanelState {
  if (status === null) return { isVisible: false, host: 'available', guest: 'available' };
  const isOnAir = status.host === 'paired' && status.guest === 'paired';
  return {
    isVisible: !isOnAir,
    host: status.host === 'absent' ? 'available' : 'joined',
    guest: status.guest === 'absent' ? 'available' : 'joined',
  };
}

export interface QrPanelElements {
  root: HTMLElement;
  /** 役割ごとの枠。中の canvas に QR を描き、`is-joined` クラスで参加済み表示にする */
  seats: Record<Role, HTMLElement>;
}

export const JOINED_CLASS = 'is-joined';

export interface QrPanel {
  update: (status: SessionStatus | null) => void;
}

/**
 * QR はブラウザ内で生成する（外部の QR 生成 API にセッション ID を渡さないため）。
 * URL は固定なので、組み立てと描画は最初の 1 回だけ。
 */
export function mountQrPanel(
  elements: QrPanelElements,
  origin: string,
  session: string,
  renderQr: (canvas: HTMLCanvasElement, text: string) => void,
): QrPanel {
  for (const role of ['host', 'guest'] as const) {
    const canvas = elements.seats[role].querySelector('canvas');
    if (canvas === null) throw new Error(`QR の canvas がありません: ${role}`);
    renderQr(canvas, buildJoinUrl(origin, session, role));
  }
  return {
    update: (status) => {
      const state = describeQrPanel(status);
      elements.root.hidden = !state.isVisible;
      for (const role of ['host', 'guest'] as const) {
        elements.seats[role].classList.toggle(JOINED_CLASS, state[role] === 'joined');
      }
    },
  };
}
