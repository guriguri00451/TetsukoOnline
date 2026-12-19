export type Speaker = 'host' | 'guest' | 'narration';

export interface ScriptLine {
  speaker: Speaker;
  text: string;
  /** パート先頭からの経過 ms */
  startMs: number;
  endMs: number;
  /** true なら字幕に加えて TTS で読み上げる */
  speak: boolean;
}

export interface Caption {
  speaker: Speaker;
  /** 表示行。1 行ずつ帯を付けるので配列のまま持つ */
  rows: readonly string[];
}

/** 字幕プレーン 960px / セル幅 40px = 24 文字。左右の余白と約物のぶら下がりを見て 20 に抑える */
export const CAPTION_CHARS_PER_ROW = 20;
export const CAPTION_MAX_ROWS = 2;

/** 行頭に来てはいけない文字。直前の行に押し込む（禁則処理の最小版） */
const NO_LINE_START = new Set(['、', '。', '，', '．', '」', '』', '）', '！', '？', 'ー']);

/**
 * オープニングの台本（仮）。前半は字幕のみ、ゲスト紹介から TTS で読み上げる。
 * introText が null（ゲスト情報を未受信）のときは紹介の行ごと出さない。
 */
export function buildOpeningScript(introText: string | null): ScriptLine[] {
  const lines: ScriptLine[] = [
    {
      speaker: 'narration',
      text: '本日も、素敵なゲストをお迎えします。',
      startMs: 1_500,
      endMs: 5_000,
      speak: false,
    },
    {
      speaker: 'host',
      text: 'みなさん、こんにちは。徹子です。',
      startMs: 5_500,
      endMs: 10_000,
      speak: false,
    },
  ];
  if (introText !== null && introText.trim() !== '') {
    lines.push({
      speaker: 'host',
      text: introText.trim(),
      startMs: 10_500,
      endMs: 31_500,
      speak: true,
    });
  }
  return lines;
}

/** 1 つの文を charsPerRow ごとの行に割る。文の頭では必ず改行する */
function splitRows(text: string, charsPerRow: number): string[] {
  const sentences = text.match(/[^。！？\n]+[。！？]?/g) ?? [];
  const rows: string[] = [];
  for (const sentence of sentences) {
    let row = '';
    for (const char of Array.from(sentence.trim())) {
      const isRowFull = Array.from(row).length >= charsPerRow;
      if (isRowFull && !NO_LINE_START.has(char)) {
        rows.push(row);
        row = '';
      }
      row += char;
    }
    if (row !== '') rows.push(row);
  }
  return rows;
}

/** 台本の 1 行を、画面に収まるページ（最大 maxRows 行）に分ける */
export function paginateCaption(
  text: string,
  charsPerRow: number = CAPTION_CHARS_PER_ROW,
  maxRows: number = CAPTION_MAX_ROWS,
): string[][] {
  const rows = splitRows(text, charsPerRow);
  const pages: string[][] = [];
  for (let index = 0; index < rows.length; index += maxRows) {
    pages.push(rows.slice(index, index + maxRows));
  }
  return pages;
}

/** elapsedMs に表示する台本の行。なければ null（直前の行を引き延ばさない） */
export function findActiveLine(lines: readonly ScriptLine[], elapsedMs: number): ScriptLine | null {
  return lines.find((line) => elapsedMs >= line.startMs && elapsedMs < line.endMs) ?? null;
}

/** 行の時間を、ページの文字数に比例して配分したときの elapsedMs のページ */
export function captionFor(line: ScriptLine, elapsedMs: number): Caption | null {
  const pages = paginateCaption(line.text);
  if (pages.length === 0) return null;
  const sizes = pages.map((page) => page.join('').length);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const progress = Math.min(
    1,
    Math.max(0, (elapsedMs - line.startMs) / (line.endMs - line.startMs)),
  );
  let consumed = 0;
  for (let index = 0; index < pages.length; index += 1) {
    consumed += sizes[index] ?? 0;
    if (progress * total < consumed || index === pages.length - 1) {
      return { speaker: line.speaker, rows: pages[index] ?? [] };
    }
  }
  return null;
}
