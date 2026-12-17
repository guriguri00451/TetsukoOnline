import { describe, expect, it, vi } from 'vitest';
import { concludeRecordedShow, type ShowEndDeps } from './showEnd';

function setup(blob: Blob | null = new Blob(['x'])) {
  const calls: string[] = [];
  const deps: ShowEndDeps = {
    stopRecording: vi.fn(() => {
      calls.push('stop');
      return Promise.resolve(blob);
    }),
    leave: vi.fn(() => calls.push('leave')),
    teardown: vi.fn(() => calls.push('teardown')),
    showSave: vi.fn(() => {
      calls.push('save');
      return Promise.resolve('requeue' as const);
    }),
  };
  return { deps, calls };
}

describe('concludeRecordedShow', () => {
  it('完走：録画を止めてから leave し、片付けのあと保存画面を出す', async () => {
    const { deps, calls } = setup();
    expect(await concludeRecordedShow(deps, false)).toBe('requeue');
    expect(calls).toEqual(['stop', 'leave', 'teardown', 'save']);
    expect(deps.showSave).toHaveBeenCalledWith(expect.any(Blob), false);
  });

  it('途切れ：先に leave して次の人とマッチしないようにし、途中までの動画を保存画面へ', async () => {
    const { deps, calls } = setup();
    await concludeRecordedShow(deps, true);
    expect(calls).toEqual(['leave', 'stop', 'teardown', 'save']);
    expect(deps.showSave).toHaveBeenCalledWith(expect.any(Blob), true);
  });

  it('録画が得られなければ保存画面を出さずトップへ', async () => {
    const { deps } = setup(null);
    expect(await concludeRecordedShow(deps, false)).toBe('top');
    expect(deps.showSave).not.toHaveBeenCalled();
  });
});
