import { describe, expect, it } from 'vitest';
import packageJsonRaw from '../../package.json?raw';
import { MEDIAPIPE_VERSION } from './mediapipeConfig';

describe('MEDIAPIPE_VERSION', () => {
  it('web/package.json の @mediapipe/tasks-vision の版と一致する', () => {
    const packageJson = JSON.parse(packageJsonRaw) as { dependencies: Record<string, string> };
    // ^ や ~ が付いていても数字部分だけで比較する
    const declared = packageJson.dependencies['@mediapipe/tasks-vision']?.replace(
      /^[\^~>=<\s]+/,
      '',
    );
    expect(MEDIAPIPE_VERSION).toBe(declared);
  });
});
