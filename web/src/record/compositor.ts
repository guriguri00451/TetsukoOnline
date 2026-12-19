import type { Caption } from '../show/script';
import {
  CAPTION_BAND_COLOR,
  CAPTION_COLORS,
  CAPTION_FONT_FAMILY,
  CAPTION_FONT_HEIGHT_RATIO,
  CAPTION_FONT_WEIGHT,
  CAPTION_LETTER_SPACING_EM,
  CAPTION_LINE_HEIGHT,
  CAPTION_OUTLINE_HEIGHT_RATIO,
} from '../ui/captionStyle';
import { SHOW_TITLE, type ShowOverlayState } from '../ui/showOverlay';

export const RECORD_WIDTH = 1280;
export const RECORD_HEIGHT = 720;

// 配色・フォントは index.html の #show 系 CSS に合わせる（半透明の黒帯 + 白文字）
const FONT_FAMILY = 'sans-serif';
const BAND_COLOR = 'rgba(0, 0, 0, 0.65)';
const TEXT_COLOR = '#fff';
const ENDING_TEXT = 'ご出演ありがとうございました';

const MARGIN = 24;
const SEGMENT_FONT_PX = 28;
const TITLE_FONT_PX = 48;
const TOPIC_FONT_PX = 36;
const TOPIC_LINE_HEIGHT = 1.4;
const TOPIC_MAX_WIDTH = 960;
const CARD_PADDING_X = 32;
const CARD_PADDING_Y = 20;
const CARD_BOTTOM = 40;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CoverRect {
  source: Rect;
  destination: Rect;
}

/** source を dst の比率で中央から切り抜く（cover）。描画先は dst 全面 */
export function coverRect(srcW: number, srcH: number, dstW: number, dstH: number): CoverRect {
  const destination = { x: 0, y: 0, width: dstW, height: dstH };
  if (srcW <= 0 || srcH <= 0) return { source: { x: 0, y: 0, width: 0, height: 0 }, destination };
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  if (srcRatio > dstRatio) {
    const width = srcH * dstRatio;
    return { source: { x: (srcW - width) / 2, y: 0, width, height: srcH }, destination };
  }
  const height = srcW / dstRatio;
  return { source: { x: 0, y: (srcH - height) / 2, width: srcW, height }, destination };
}

/**
 * maxWidth に収まるよう 1 文字単位で折り返す。日本語は単語区切りがないため。
 * 1 文字が幅を超えても無限ループにせず、その 1 文字だけで 1 行にする。明示的な改行も尊重する。
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const char of Array.from(paragraph)) {
      if (line !== '' && measure(line + char) > maxWidth) {
        lines.push(line);
        line = char;
      } else {
        line += char;
      }
    }
    if (line !== '') lines.push(line);
  }
  return lines;
}

export class RecordingCompositor {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;

  /** テストでは 2D コンテキストのフェイクを持つ canvas を渡す */
  constructor(canvas: HTMLCanvasElement = document.createElement('canvas')) {
    canvas.width = RECORD_WIDTH;
    canvas.height = RECORD_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('録画用 canvas の 2D コンテキストを取得できません');
    this.canvas = canvas;
    this.context = context;
  }

  captureStream(fps: number): MediaStream {
    return this.canvas.captureStream(fps);
  }

  /** studio.render() と同じフレーム内で呼ぶこと（WebGL の描画バッファは次フレームで消える） */
  draw(source: HTMLCanvasElement, telop: ShowOverlayState | null): void {
    this.drawSource(source);
    if (telop) this.drawTelop(telop);
  }

  private drawSource(source: HTMLCanvasElement): void {
    const { source: from, destination: to } = coverRect(
      source.width,
      source.height,
      RECORD_WIDTH,
      RECORD_HEIGHT,
    );
    this.context.fillStyle = '#000';
    this.context.fillRect(0, 0, RECORD_WIDTH, RECORD_HEIGHT);
    if (from.width === 0) return;
    this.context.drawImage(
      source,
      from.x,
      from.y,
      from.width,
      from.height,
      to.x,
      to.y,
      to.width,
      to.height,
    );
  }

  private drawTelop(telop: ShowOverlayState): void {
    this.drawSegmentLabel(telop.label);
    if (telop.kind === 'opening') this.drawOpeningTitle();
    if (telop.topicText !== null) this.drawTopicCard(telop.topicText);
    if (telop.kind === 'ending') this.drawEnding();
    if (telop.caption) this.drawCaption(telop.caption);
  }

  private setFont(px: number, isBold = false): void {
    this.context.font = `${isBold ? 'bold ' : ''}${px}px ${FONT_FAMILY}`;
  }

  private drawSegmentLabel(label: string): void {
    const ctx = this.context;
    this.setFont(SEGMENT_FONT_PX);
    const width = ctx.measureText(label).width + 24;
    const height = SEGMENT_FONT_PX + 16;
    ctx.fillStyle = BAND_COLOR;
    ctx.fillRect(MARGIN, MARGIN, width, height);
    ctx.fillStyle = TEXT_COLOR;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, MARGIN + 12, MARGIN + height / 2);
  }

  private drawOpeningTitle(): void {
    const ctx = this.context;
    this.setFont(TITLE_FONT_PX, true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 映像の上に直接載せるので、CSS の text-shadow 相当で縁を付ける
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 8;
    ctx.fillStyle = TEXT_COLOR;
    ctx.fillText(SHOW_TITLE, RECORD_WIDTH / 2, MARGIN + TITLE_FONT_PX);
    ctx.shadowBlur = 0;
  }

  private drawTopicCard(text: string): void {
    const ctx = this.context;
    this.setFont(TOPIC_FONT_PX);
    const lines = wrapText(text, TOPIC_MAX_WIDTH, (value) => ctx.measureText(value).width);
    if (lines.length === 0) return;
    const lineHeight = TOPIC_FONT_PX * TOPIC_LINE_HEIGHT;
    const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
    const width = Math.min(widest, TOPIC_MAX_WIDTH) + CARD_PADDING_X * 2;
    const height = lineHeight * lines.length + CARD_PADDING_Y * 2;
    const left = (RECORD_WIDTH - width) / 2;
    const top = RECORD_HEIGHT - CARD_BOTTOM - height;
    ctx.fillStyle = BAND_COLOR;
    ctx.fillRect(left, top, width, height);
    ctx.fillStyle = TEXT_COLOR;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    lines.forEach((line, index) => {
      ctx.fillText(line, left + CARD_PADDING_X, top + CARD_PADDING_Y + lineHeight * (index + 0.5));
    });
  }

  /** DOM の #show-caption と同じ見た目（帯は行ごとに文字幅ぴったり、縁は黒） */
  private drawCaption(caption: Caption): void {
    const ctx = this.context;
    const fontPx = RECORD_HEIGHT * CAPTION_FONT_HEIGHT_RATIO;
    const lineHeight = fontPx * CAPTION_LINE_HEIGHT;
    const spacing = fontPx * CAPTION_LETTER_SPACING_EM;
    const outline = Math.max(1, RECORD_HEIGHT * CAPTION_OUTLINE_HEIGHT_RATIO * 2);
    ctx.font = `${CAPTION_FONT_WEIGHT} ${fontPx}px ${CAPTION_FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    // 古い Chrome には letterSpacing が無い。無くても等幅グリッドが少し詰まるだけで読める
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
    const bottom = RECORD_HEIGHT * 0.06;
    const top = RECORD_HEIGHT - bottom - lineHeight * caption.rows.length;
    caption.rows.forEach((row, index) => {
      const padding = fontPx * 0.2;
      const width = ctx.measureText(row).width + padding * 2;
      const left = (RECORD_WIDTH - width) / 2;
      const rowTop = top + lineHeight * index;
      ctx.fillStyle = CAPTION_BAND_COLOR;
      ctx.fillRect(left, rowTop, width, lineHeight);
      const centerY = rowTop + lineHeight / 2;
      ctx.lineJoin = 'round';
      ctx.lineWidth = outline * 2;
      ctx.strokeStyle = '#000';
      ctx.strokeText(row, left + padding, centerY);
      ctx.fillStyle = CAPTION_COLORS[caption.speaker];
      ctx.fillText(row, left + padding, centerY);
    });
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  private drawEnding(): void {
    const ctx = this.context;
    this.setFont(TOPIC_FONT_PX);
    const width = ctx.measureText(ENDING_TEXT).width + CARD_PADDING_X * 2;
    const height = TOPIC_FONT_PX + CARD_PADDING_Y * 2;
    const left = (RECORD_WIDTH - width) / 2;
    const top = RECORD_HEIGHT - CARD_BOTTOM - height;
    ctx.fillStyle = BAND_COLOR;
    ctx.fillRect(left, top, width, height);
    ctx.fillStyle = TEXT_COLOR;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ENDING_TEXT, RECORD_WIDTH / 2, top + height / 2);
  }
}
