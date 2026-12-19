import type { Caption } from '../show/script';
import {
  CAPTION_BAND_COLOR,
  CAPTION_BAND_PADDING_X,
  CAPTION_BOTTOM_MARGIN,
  CAPTION_CELL_HEIGHT,
  CAPTION_CELL_WIDTH,
  CAPTION_COLORS,
  CAPTION_FONT_FAMILY,
  CAPTION_FONT_PX,
  CAPTION_FONT_WEIGHT,
  CAPTION_OUTLINE_PX,
  CAPTION_PLANE_HEIGHT,
  CAPTION_PLANE_WIDTH,
} from './captionStyle';

export const CAPTION_FONT = `${CAPTION_FONT_WEIGHT} ${CAPTION_FONT_PX}px ${CAPTION_FONT_FAMILY}`;

/**
 * 960×540 の字幕プレーンに字幕を描く。帯は行ごとに文字幅＋左右の余白（角丸なし）、
 * 文字は 1 文字ずつセル中央に置く（等幅グリッド。letterSpacing の対応差を避ける）。
 */
export function drawCaptionPlane(ctx: CanvasRenderingContext2D, caption: Caption | null): void {
  ctx.clearRect(0, 0, CAPTION_PLANE_WIDTH, CAPTION_PLANE_HEIGHT);
  if (!caption) return;
  ctx.font = CAPTION_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = CAPTION_OUTLINE_PX * 2;
  ctx.strokeStyle = '#000';
  const top =
    CAPTION_PLANE_HEIGHT - CAPTION_BOTTOM_MARGIN - CAPTION_CELL_HEIGHT * caption.rows.length;
  caption.rows.forEach((row, rowIndex) => {
    const chars = Array.from(row);
    const textWidth = chars.length * CAPTION_CELL_WIDTH;
    const bandWidth = textWidth + CAPTION_BAND_PADDING_X * 2;
    const bandLeft = (CAPTION_PLANE_WIDTH - bandWidth) / 2;
    const left = bandLeft + CAPTION_BAND_PADDING_X;
    const rowTop = top + CAPTION_CELL_HEIGHT * rowIndex;
    ctx.fillStyle = CAPTION_BAND_COLOR;
    ctx.fillRect(bandLeft, rowTop, bandWidth, CAPTION_CELL_HEIGHT);
    chars.forEach((char, charIndex) => {
      const x = left + CAPTION_CELL_WIDTH * (charIndex + 0.5);
      const y = rowTop + CAPTION_CELL_HEIGHT / 2;
      ctx.strokeText(char, x, y);
      ctx.fillStyle = CAPTION_COLORS[caption.speaker];
      ctx.fillText(char, x, y);
    });
  });
}

/** 字幕プレーン（canvas 1 枚）。画面表示と録画の両方が同じ絵を使う */
export interface CaptionPlane {
  readonly canvas: HTMLCanvasElement;
  /** 同じ字幕なら再描画しない。フォント読み込み待ちで崩れないよう、読み込み後に描き直す */
  render: (caption: Caption | null) => void;
}

export function createCaptionPlane(canvas: HTMLCanvasElement): CaptionPlane {
  canvas.width = CAPTION_PLANE_WIDTH;
  canvas.height = CAPTION_PLANE_HEIGHT;
  const ctx = canvas.getContext('2d');
  let currentKey = '';
  const render = (caption: Caption | null): void => {
    const key = caption ? `${caption.speaker}\n${caption.rows.join('\n')}` : '';
    if (key === currentKey) return;
    currentKey = key;
    if (!ctx) return;
    drawCaptionPlane(ctx, caption);
    if (caption && typeof document !== 'undefined' && document.fonts) {
      // 必要なスライスだけ読む（日本語フォントは unicode-range で分割されている）
      void document.fonts.load(CAPTION_FONT, caption.rows.join('')).then(() => {
        if (currentKey === key) drawCaptionPlane(ctx, caption);
      });
    }
  };
  return { canvas, render };
}
