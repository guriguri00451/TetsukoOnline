import { createCaptionPlane, type CaptionPlane } from '../ui/captionPlane';
import { ENDING_TEXT, SHOW_LOGO_URL, SHOW_TITLE, type ShowOverlayState } from '../ui/showOverlay';

export const RECORD_WIDTH = 1280;
export const RECORD_HEIGHT = 720;

export interface TelopStyle {
  ink: string;
  gold: string;
  glass: string;
  cream: string;
  woodDark: string;
  fontTitle: string;
}

// tokens.css を読めないとき（テスト・読み込み前）の値。生の色コードはここだけに置く
const FALLBACK_TELOP_STYLE: TelopStyle = {
  ink: '#3b2a20',
  gold: '#b9975b',
  glass: 'rgba(255, 241, 220, 0.72)',
  cream: '#fff1dc',
  woodDark: '#5a2e22',
  fontTitle: "'Shippori Mincho B1', 'Hiragino Mincho ProN', 'Yu Mincho', serif",
};

const TOKEN_NAMES: Record<keyof TelopStyle, string> = {
  ink: '--tetsuko-ink',
  gold: '--tetsuko-gold',
  glass: '--tetsuko-glass',
  cream: '--tetsuko-cream',
  woodDark: '--tetsuko-wood-dark',
  fontTitle: '--tetsuko-font-title',
};

/** CSS カスタムプロパティから配色を読む。空文字のものはフォールバック値にする */
export function readTelopStyle(read: (name: string) => string): TelopStyle {
  const style = { ...FALLBACK_TELOP_STYLE };
  for (const key of Object.keys(TOKEN_NAMES) as (keyof TelopStyle)[]) {
    const value = read(TOKEN_NAMES[key]).trim();
    if (value !== '') style[key] = value;
  }
  return style;
}

function readTelopStyleFromDocument(): TelopStyle {
  if (typeof document === 'undefined') return { ...FALLBACK_TELOP_STYLE };
  const computed = getComputedStyle(document.documentElement);
  return readTelopStyle((name) => computed.getPropertyValue(name));
}

const CARD_RADIUS = 8;
const CARD_BORDER_PX = 2;

const MARGIN = 24;
const SEGMENT_FONT_PX = 28;
const TITLE_FONT_PX = 48;
const TITLE_LOGO_MAX_WIDTH = 360;
const TITLE_LOGO_MAX_HEIGHT = 120;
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

/** 録画に写す元。canvas の region（px、左上原点）の部分を 16:9 に切り抜いて使う */
export interface RecordSource {
  canvas: CanvasImageSource;
  region: Rect;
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

export interface LogoImage {
  complete: boolean;
  naturalWidth: number;
  naturalHeight: number;
}

function loadDefaultLogo(): (HTMLImageElement & LogoImage) | null {
  if (typeof Image === 'undefined') return null;
  const image = new Image();
  image.src = SHOW_LOGO_URL;
  return image;
}

export class RecordingCompositor {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly logo: (CanvasImageSource & LogoImage) | null;
  private readonly style: TelopStyle;

  /** テストでは 2D コンテキストのフェイクを持つ canvas を渡す */
  constructor(
    canvas: HTMLCanvasElement = document.createElement('canvas'),
    logo: (CanvasImageSource & LogoImage) | null = loadDefaultLogo(),
    private readonly captionPlane: CaptionPlane = createCaptionPlane(
      document.createElement('canvas'),
    ),
  ) {
    canvas.width = RECORD_WIDTH;
    canvas.height = RECORD_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('録画用 canvas の 2D コンテキストを取得できません');
    this.canvas = canvas;
    this.context = context;
    this.logo = logo;
    // 描画のたびに getComputedStyle を呼ばないよう、構築時に 1 回だけ読む
    this.style = readTelopStyleFromDocument();
  }

  captureStream(fps: number): MediaStream {
    return this.canvas.captureStream(fps);
  }

  /** studio.render() と同じフレーム内で呼ぶこと（WebGL の描画バッファは次フレームで消える） */
  draw(source: RecordSource, telop: ShowOverlayState | null): void {
    this.drawSource(source);
    if (telop) this.drawTelop(telop);
  }

  private drawSource({ canvas, region }: RecordSource): void {
    const { source: from, destination: to } = coverRect(
      region.width,
      region.height,
      RECORD_WIDTH,
      RECORD_HEIGHT,
    );
    this.context.fillStyle = '#000';
    this.context.fillRect(0, 0, RECORD_WIDTH, RECORD_HEIGHT);
    if (from.width === 0) return;
    this.context.drawImage(
      canvas,
      region.x + from.x,
      region.y + from.y,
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
    // 画面と同じ 960×540 のプレーンを拡大して重ねる（録画でも同じ柔らかい輪郭になる）
    this.captionPlane.render(telop.caption);
    this.context.drawImage(this.captionPlane.canvas, 0, 0, RECORD_WIDTH, RECORD_HEIGHT);
  }

  private setFont(px: number, isBold = false): void {
    this.context.font = `${isBold ? 'bold ' : ''}${px}px ${this.style.fontTitle}`;
  }

  /** 画面側のガラス帯（クリーム地＋金の縁）を角丸矩形で近似する */
  private fillCard(x: number, y: number, width: number, height: number): void {
    const ctx = this.context;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, CARD_RADIUS);
    ctx.fillStyle = this.style.glass;
    ctx.fill();
    ctx.lineWidth = CARD_BORDER_PX;
    ctx.strokeStyle = this.style.gold;
    ctx.stroke();
  }

  private drawSegmentLabel(label: string): void {
    const ctx = this.context;
    this.setFont(SEGMENT_FONT_PX);
    const width = ctx.measureText(label).width + 24;
    const height = SEGMENT_FONT_PX + 16;
    this.fillCard(MARGIN, MARGIN, width, height);
    ctx.fillStyle = this.style.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, MARGIN + 12, MARGIN + height / 2);
  }

  private drawOpeningTitle(): void {
    const ctx = this.context;
    const logo = this.logo;
    if (logo && logo.complete && logo.naturalWidth > 0 && logo.naturalHeight > 0) {
      const scale = Math.min(
        TITLE_LOGO_MAX_WIDTH / logo.naturalWidth,
        TITLE_LOGO_MAX_HEIGHT / logo.naturalHeight,
      );
      const width = logo.naturalWidth * scale;
      const height = logo.naturalHeight * scale;
      ctx.shadowColor = this.style.woodDark;
      ctx.shadowBlur = 8;
      ctx.drawImage(logo, (RECORD_WIDTH - width) / 2, MARGIN, width, height);
      ctx.shadowBlur = 0;
      return;
    }
    this.setFont(TITLE_FONT_PX, true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 映像の上に直接載せるので、CSS の text-shadow 相当で縁を付ける
    ctx.shadowColor = this.style.woodDark;
    ctx.shadowBlur = 8;
    ctx.fillStyle = this.style.cream;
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
    this.fillCard(left, top, width, height);
    ctx.fillStyle = this.style.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    lines.forEach((line, index) => {
      ctx.fillText(line, left + CARD_PADDING_X, top + CARD_PADDING_Y + lineHeight * (index + 0.5));
    });
  }

  private drawEnding(): void {
    const ctx = this.context;
    this.setFont(TOPIC_FONT_PX);
    const width = ctx.measureText(ENDING_TEXT).width + CARD_PADDING_X * 2;
    const height = TOPIC_FONT_PX + CARD_PADDING_Y * 2;
    const left = (RECORD_WIDTH - width) / 2;
    const top = RECORD_HEIGHT - CARD_BOTTOM - height;
    this.fillCard(left, top, width, height);
    ctx.fillStyle = this.style.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ENDING_TEXT, RECORD_WIDTH / 2, top + height / 2);
  }
}
