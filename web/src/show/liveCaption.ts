import { paginateCaption, type Caption, type Speaker } from './script';

/** 最後の更新からこの時間が過ぎたら字幕を消す。話し終わりで居座らないように */
export const LIVE_CAPTION_HOLD_MS = 4_000;

interface LiveEntry {
  speaker: Speaker;
  text: string;
  updatedMs: number;
}

/**
 * 音声認識の結果を字幕にする。自分と相手のどちらも受け付け、新しく更新された方を出す
 * （トークは基本的に交互に話すため、同時表示はしない）。
 */
export class LiveCaptions {
  private latest: LiveEntry | null = null;

  set(speaker: Speaker, text: string, nowMs: number): void {
    const trimmed = text.trim();
    if (trimmed === '') return;
    this.latest = { speaker, text: trimmed, updatedMs: nowMs };
  }

  clear(): void {
    this.latest = null;
  }

  /** 認識途中の長い文でも読めるよう、末尾のページだけ出す */
  current(nowMs: number): Caption | null {
    const entry = this.latest;
    if (!entry || nowMs - entry.updatedMs >= LIVE_CAPTION_HOLD_MS) return null;
    const lastPage = paginateCaption(entry.text).at(-1);
    return lastPage ? { speaker: entry.speaker, rows: lastPage } : null;
  }
}
