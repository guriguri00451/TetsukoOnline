import type { Speaker } from '../show/script';

/** 話者色（字幕放送の優先順位：黄→水色→白）。徹子=黄、ゲスト=水色、ナレーション=白 */
export const CAPTION_COLORS: Record<Speaker, string> = {
  host: '#ffff00',
  guest: '#00ffff',
  narration: '#ffffff',
};

/** 受信機内蔵フォントで描かれるため実物は機種ごとに違う。丸ゴ系の中太で寄せる */
export const CAPTION_FONT_FAMILY = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif';
export const CAPTION_FONT_WEIGHT = 500;
/** 字幕プレーン 960×540 の 36px = 画面高さの 6.7% */
export const CAPTION_FONT_HEIGHT_RATIO = 0.067;
/** セル 40×60 / 文字 36 */
export const CAPTION_LINE_HEIGHT = 60 / 36;
export const CAPTION_LETTER_SPACING_EM = 4 / 36;
export const CAPTION_BAND_COLOR = 'rgba(0, 0, 0, 0.4)';
/** 縁取りは 1080p で 2px 相当 */
export const CAPTION_OUTLINE_HEIGHT_RATIO = 2 / 1080;
