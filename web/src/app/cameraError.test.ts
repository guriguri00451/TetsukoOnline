import { describe, expect, it } from 'vitest';
import { describeCameraError } from './cameraError';

const domError = (name: string, message = ''): DOMException => new DOMException(message, name);

describe('describeCameraError', () => {
  it.each(['NotAllowedError', 'SecurityError'])('%s は拒否として鍵アイコンの案内を出す', (name) => {
    const result = describeCameraError(domError(name));
    expect(result.title).toContain('許可されていません');
    expect(result.howToFix).toContain('鍵アイコン');
  });

  it.each(['NotFoundError', 'OverconstrainedError'])('%s はカメラが無い扱い', (name) => {
    expect(describeCameraError(domError(name)).title).toContain('見つかりません');
  });

  it('NotReadableError は他のアプリが使用中の案内', () => {
    expect(describeCameraError(domError('NotReadableError')).howToFix).toContain('他のアプリ');
  });

  it('それ以外は元のメッセージを案内に含める', () => {
    const result = describeCameraError(domError('AbortError', 'boom detail'));
    expect(result.howToFix).toContain('boom detail');
  });

  it('DOMException でない値でも落ちずに不明扱いにする', () => {
    expect(describeCameraError('weird').howToFix).toContain('weird');
  });
});
