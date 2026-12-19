import { describe, expect, it } from 'vitest';
import { LIVE_CAPTION_HOLD_MS, LiveCaptions } from './liveCaption';

describe('LiveCaptions', () => {
  it('何も設定していなければ null', () => {
    expect(new LiveCaptions().current(0)).toBeNull();
  });
  it('設定した直後は話者つきで返す', () => {
    const captions = new LiveCaptions();
    captions.set('guest', 'こんにちは', 1000);
    expect(captions.current(1000)).toEqual({ speaker: 'guest', rows: ['こんにちは'] });
  });
  it('保持時間ちょうどで消える', () => {
    const captions = new LiveCaptions();
    captions.set('host', 'こんにちは', 0);
    expect(captions.current(LIVE_CAPTION_HOLD_MS)).toBeNull();
  });
  it('空白だけの結果では直前の字幕を消さない', () => {
    const captions = new LiveCaptions();
    captions.set('host', 'こんにちは', 0);
    captions.set('host', '  ', 100);
    expect(captions.current(100)?.rows).toEqual(['こんにちは']);
  });
  it('新しく更新された話者の字幕に切り替わる', () => {
    const captions = new LiveCaptions();
    captions.set('host', 'はい', 0);
    captions.set('guest', 'いいえ', 500);
    expect(captions.current(500)?.speaker).toBe('guest');
  });
  it('長い文は末尾のページだけ返す', () => {
    const captions = new LiveCaptions();
    captions.set('host', 'あ。い。う。', 0);
    expect(captions.current(0)?.rows).toEqual(['う。']);
  });
  it('clear すると消える', () => {
    const captions = new LiveCaptions();
    captions.set('host', 'はい', 0);
    captions.clear();
    expect(captions.current(0)).toBeNull();
  });
});
