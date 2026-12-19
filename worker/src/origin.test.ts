import { describe, expect, it } from 'vitest';
import { isAllowedOrigin } from './origin';

const SELF = 'https://app.workers.dev';

describe('isAllowedOrigin', () => {
  it('同一オリジンなら許可する', () => {
    expect(isAllowedOrigin(SELF, SELF, undefined)).toBe(true);
  });

  it('ポートが違えば拒否する', () => {
    expect(isAllowedOrigin('https://app.workers.dev:8443', SELF, undefined)).toBe(false);
  });

  it('スキームが違えば拒否する（http と https）', () => {
    expect(isAllowedOrigin('http://app.workers.dev', SELF, undefined)).toBe(false);
  });

  it('Origin ヘッダーが無ければ拒否する', () => {
    expect(isAllowedOrigin(null, SELF, 'https://app.workers.dev')).toBe(false);
  });

  it('文字列 "null" は拒否する', () => {
    expect(isAllowedOrigin('null', SELF, 'null')).toBe(false);
  });

  it('許可リストに一致すれば許可する', () => {
    expect(isAllowedOrigin('http://localhost:5173', SELF, 'http://localhost:5173')).toBe(true);
  });

  it('許可リストの空白・空要素・末尾スラッシュ・パスを無視して比較する', () => {
    const csv = ' ,https://a.example/ , http://localhost:5173/path ,,';
    expect(isAllowedOrigin('https://a.example', SELF, csv)).toBe(true);
    expect(isAllowedOrigin('http://localhost:5173', SELF, csv)).toBe(true);
  });

  it('不正な URL の要素は無視し、他の要素は有効なまま', () => {
    const csv = 'not a url,http://localhost:5173';
    expect(isAllowedOrigin('http://localhost:5173', SELF, csv)).toBe(true);
    expect(isAllowedOrigin('https://evil.example', SELF, csv)).toBe(false);
  });

  it('許可リスト未設定・空文字なら同一オリジン以外は拒否する', () => {
    expect(isAllowedOrigin('http://localhost:5173', SELF, undefined)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5173', SELF, '')).toBe(false);
  });

  it('ワイルドカードは効かない', () => {
    expect(isAllowedOrigin('https://evil.example', SELF, '*')).toBe(false);
    expect(isAllowedOrigin('https://x.example.com', SELF, 'https://*.example.com')).toBe(false);
  });

  it('許可リストの "null" 要素で Origin: null を通さない', () => {
    expect(isAllowedOrigin('null', SELF, 'null,data:text/html,x')).toBe(false);
  });
});
