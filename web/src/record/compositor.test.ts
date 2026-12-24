import { describe, expect, it, vi } from 'vitest';
import type { CaptionPlane } from '../ui/captionPlane';
import { ENDING_TEXT, type ShowOverlayState } from '../ui/showOverlay';
import {
  coverRect,
  RECORD_HEIGHT,
  RECORD_WIDTH,
  readTelopStyle,
  RecordingCompositor,
  type RecordSource,
  wrapText,
} from './compositor';

// 全角 10px、半角 5px の等幅フェイク
const measure = (text: string): number =>
  Array.from(text).reduce((sum, char) => sum + (char.charCodeAt(0) > 0xff ? 10 : 5), 0);

describe('coverRect', () => {
  it('横長の元は左右を中央から切り落とす', () => {
    const { source, destination } = coverRect(2000, 720, 1280, 720);
    expect(source).toEqual({ x: (2000 - 1280) / 2, y: 0, width: 1280, height: 720 });
    expect(destination).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
  });

  it('縦長の元は上下を中央から切り落とす', () => {
    const { source } = coverRect(720, 1280, 1280, 720);
    expect(source).toEqual({ x: 0, y: (1280 - 405) / 2, width: 720, height: 405 });
  });

  it('同比率なら全面をそのまま使う', () => {
    const { source } = coverRect(640, 360, 1280, 720);
    expect(source).toEqual({ x: 0, y: 0, width: 640, height: 360 });
  });
});

describe('wrapText', () => {
  it('空文字は行なし', () => {
    expect(wrapText('', 100, measure)).toEqual([]);
  });

  it('1 行に収まるならそのまま返す', () => {
    expect(wrapText('こんにちは', 100, measure)).toEqual(['こんにちは']);
  });

  it('幅を超えたら 1 文字単位で折り返す', () => {
    expect(wrapText('あいうえおかきく', 30, measure)).toEqual(['あいう', 'えおか', 'きく']);
  });

  it('1 文字が幅を超えても 1 文字 1 行で進む', () => {
    expect(wrapText('あいう', 5, measure)).toEqual(['あ', 'い', 'う']);
  });
});

function createFakeCanvas(): {
  canvas: HTMLCanvasElement;
  texts: string[];
  drawCount: () => number;
  drawImageCalls: unknown[][];
} {
  const texts: string[] = [];
  const drawImageCalls: unknown[][] = [];
  let drawCount = 0;
  const context = {
    fillRect: () => undefined,
    beginPath: () => undefined,
    roundRect: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    fillText: (text: string) => texts.push(text),
    strokeText: () => undefined,
    drawImage: (...args: unknown[]) => {
      drawCount += 1;
      drawImageCalls.push(args);
    },
    measureText: (text: string) => ({ width: measure(text) }),
  };
  const canvas = { getContext: () => context } as unknown as HTMLCanvasElement;
  return { canvas, texts, drawCount: () => drawCount, drawImageCalls };
}

function fullFrame(width: number, height: number): RecordSource {
  return { canvas: {} as HTMLCanvasElement, region: { x: 0, y: 0, width, height } };
}

function createFakePlane(): CaptionPlane {
  return { canvas: {} as HTMLCanvasElement, render: vi.fn() };
}

const baseState: ShowOverlayState = {
  kind: 'topic',
  label: 'お題トーク',
  remainingMs: 61_000,
  role: 'host',
  canSkip: true,
  guestProfile: { name: '山田', title: '会社員', intro: 'カンペ本文' },
  topicText: null,
  topicChoices: [{ id: 'a', text: '選択肢A' }],
  choiceRemainingMs: 5000,
  caption: null,
};

function drawWith(
  state: ShowOverlayState | null,
  logo?:
    (CanvasImageSource & { complete: boolean; naturalWidth: number; naturalHeight: number }) | null,
): { texts: string[]; drawCount: () => number } {
  const fake = createFakeCanvas();
  const source = fullFrame(1920, 1080);
  new RecordingCompositor(fake.canvas, logo, createFakePlane()).draw(source, state);
  return fake;
}

describe('RecordingCompositor.draw の字幕', () => {
  it('字幕プレーンに字幕を渡し、拡大して重ねる', () => {
    const plane = createFakePlane();
    const fake = createFakeCanvas();
    const caption = { speaker: 'host' as const, rows: ['一行目', '二行目'] };
    new RecordingCompositor(fake.canvas, null, plane).draw(fullFrame(1920, 1080), {
      ...baseState,
      caption,
    });
    expect(plane.render).toHaveBeenCalledWith(caption);
    // 映像 1 回 + 字幕プレーン 1 回
    expect(fake.drawCount()).toBe(2);
  });
});

describe('RecordingCompositor.draw の映像の切り抜き', () => {
  it('region が 16:9 ならその領域だけをそのまま全面に描く', () => {
    const fake = createFakeCanvas();
    const source: RecordSource = {
      canvas: {} as HTMLCanvasElement,
      region: { x: 0, y: 0, width: 1280, height: 720 },
    };

    new RecordingCompositor(fake.canvas, null, createFakePlane()).draw(source, null);

    expect(fake.drawImageCalls[0]?.slice(1)).toEqual([0, 0, 1280, 720, 0, 0, 1280, 720]);
  });

  it('region がずれていれば切り抜き位置もずらす', () => {
    const fake = createFakeCanvas();
    const source: RecordSource = {
      canvas: {} as HTMLCanvasElement,
      region: { x: 100, y: 50, width: 1920, height: 1440 },
    };

    new RecordingCompositor(fake.canvas, null, createFakePlane()).draw(source, null);

    // 1920×1440 を 16:9 に中央から切り抜く（上下 180 ずつ落とす）
    expect(fake.drawImageCalls[0]?.slice(1, 5)).toEqual([100, 230, 1920, 1080]);
  });
});

describe('RecordingCompositor.draw', () => {
  it('canvas を 1280×720 にする', () => {
    const fake = createFakeCanvas();
    new RecordingCompositor(fake.canvas, null, createFakePlane());
    expect([fake.canvas.width, fake.canvas.height]).toEqual([RECORD_WIDTH, RECORD_HEIGHT]);
  });

  it('telop が null なら映像だけを描く', () => {
    const { texts, drawCount } = drawWith(null);
    expect(drawCount()).toBe(1);
    expect(texts).toEqual([]);
  });

  it('パート名と決まったお題の本文を描く', () => {
    const { texts } = drawWith({ ...baseState, topicText: '好きな食べ物' });
    expect(texts).toEqual(['お題トーク', '好きな食べ物']);
  });

  it('カンペ・4 択・残り時間は描かない（ロゴ未ロード時は文字へフォールバック）', () => {
    const { texts } = drawWith({ ...baseState, kind: 'opening', label: 'オープニング' }, null);
    expect(texts).toEqual(['オープニング', 'テチコの部屋オンライン']);
  });

  it('オープニングではロード済みロゴ画像を文字の代わりに描く', () => {
    const logo = {
      complete: true,
      naturalWidth: 1200,
      naturalHeight: 523,
    } as unknown as HTMLImageElement;
    const { texts, drawCount } = drawWith(
      { ...baseState, kind: 'opening', label: 'オープニング' },
      logo,
    );
    // 映像 + ロゴ + 字幕プレーン（字幕が無くても毎回重ねる）
    expect(drawCount()).toBe(3);
    expect(texts).toEqual(['オープニング']);
  });

  it('エンディングでは謝辞を描く', () => {
    const { texts } = drawWith({ ...baseState, kind: 'ending', label: 'エンディング' });
    expect(texts).toContain(ENDING_TEXT);
  });
});

describe('readTelopStyle', () => {
  it('トークンが読めたときはその値を返す', () => {
    const style = readTelopStyle((name) => (name === '--tetsuko-ink' ? ' #123456 ' : ''));
    expect(style.ink).toBe('#123456');
  });

  it('トークンが空のときはフォールバック値を返す', () => {
    const style = readTelopStyle(() => '');
    expect(style.fontTitle).toContain('Mincho');
    expect(style.ink).not.toBe('');
  });
});
