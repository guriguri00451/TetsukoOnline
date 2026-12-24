import type { Speaker } from '../show/script';

/** 話者色（字幕放送の優先順位：黄→水色→白）。テチコ=黄、ゲスト=水色、ナレーション=白 */
export const CAPTION_COLORS: Record<Speaker, string> = {
  host: '#ffff00',
  guest: '#00ffff',
  narration: '#ffffff',
};

/** 受信機内蔵フォントで描かれるため実物は機種ごとに違う。同梱の M PLUS Rounded 1c Medium で寄せる */
export const CAPTION_FONT_FAMILY = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif';
export const CAPTION_FONT_WEIGHT = 500;
export const CAPTION_BAND_COLOR = 'rgba(0, 0, 0, 0.4)';

/** 字幕プレーン。960×540 で描いて画面へ拡大する（拡大で輪郭が少し柔らかくなるのが「テレビらしさ」） */
export const CAPTION_PLANE_WIDTH = 960;
export const CAPTION_PLANE_HEIGHT = 540;
export const CAPTION_FONT_PX = 30;
/** 1 文字の表示区画 33×50（字間・行間込み）。等幅グリッドに並べる */
export const CAPTION_CELL_WIDTH = 33;
export const CAPTION_CELL_HEIGHT = 50;
/** 帯の左右の余白。ないと先頭・末尾の文字が帯の端に接して窮屈に見える */
export const CAPTION_BAND_PADDING_X = 10;
/** 縁取りは 1080p で 2px 相当 = プレーンでは 1px。両側に出るので線幅は 2 倍 */
export const CAPTION_OUTLINE_PX = 1;
/** 画面下端からの余白（高さの約 2%） */
export const CAPTION_BOTTOM_MARGIN = 10;
