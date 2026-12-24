export type Speaker = 'host' | 'guest' | 'narration';

export interface ScriptLine {
  speaker: Speaker;
  text: string;
  /** パート先頭からの経過 ms */
  startMs: number;
  endMs: number;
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

/** 読む速さ（文字/秒）。台本の行の長さはこれと文字数から決める */
const READING_CHARS_PER_SECOND = 6;
const READING_PADDING_MS = 600;
const LINE_GAP_MS = 400;
const SCRIPT_START_MS = 1_000;

export interface ScriptProfile {
  name: string;
  title: string;
  intro: string;
}

/** 読み終わるのに足りる時間。字幕はこの長さだけ出して消す */
export function readingDurationMs(text: string): number {
  return (
    Math.ceil((Array.from(text).length / READING_CHARS_PER_SECOND) * 1000) + READING_PADDING_MS
  );
}

/** 行を順番に並べ、各行の長さを文字数から決める */
function sequenceLines(entries: readonly { speaker: Speaker; text: string }[]): ScriptLine[] {
  const lines: ScriptLine[] = [];
  let cursorMs = SCRIPT_START_MS;
  for (const { speaker, text } of entries) {
    const endMs = cursorMs + readingDurationMs(text);
    lines.push({ speaker, text, startMs: cursorMs, endMs });
    cursorMs = endMs + LINE_GAP_MS;
  }
  return lines;
}

/**
 * オープニングの台本。司会はこの字幕をカンペとして読む（読み上げはしない）。
 * ゲスト情報を未受信（null）の間は、情報がなくても読める最初の 1 行だけ出す。
 */
export function buildOpeningScript(profile: ScriptProfile | null): ScriptLine[] {
  const entries: { speaker: Speaker; text: string }[] = [
    { speaker: 'host', text: 'みなさん、こんにちは。テチコです。' },
  ];
  if (profile) {
    const name = profile.name.trim();
    entries.push(
      { speaker: 'host', text: `今日のお客様は、${profile.title.trim()}の${name}さんです。` },
      { speaker: 'host', text: `${name}さんは、${profile.intro.trim()}だそうです。` },
      { speaker: 'host', text: 'どんなお話が聞けるのか、楽しみですね。' },
    );
  }
  return sequenceLines(entries);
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
