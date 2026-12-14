import { describe, expect, it, vi } from 'vitest';
import { LevelMonitor, type LevelReader } from './showAssets';

function createFactory() {
  const readers = new Map<MediaStream, { level: number; dispose: ReturnType<typeof vi.fn> }>();
  const create = (stream: MediaStream): LevelReader => {
    const state = { level: 0, dispose: vi.fn() };
    readers.set(stream, state);
    return { read: () => state.level, dispose: state.dispose };
  };
  return { readers, create };
}

describe('LevelMonitor', () => {
  it('相手の音声が無い間は相手の音量が 0', () => {
    const factory = createFactory();
    const own = {} as MediaStream;
    factory.readers.set(own, { level: 0, dispose: vi.fn() });
    const monitor = new LevelMonitor(own, factory.create);
    factory.readers.get(own)!.level = 0.3;
    expect(monitor.read(null)).toEqual({ ownLevel: 0.3, remoteLevel: 0 });
  });

  it('相手の音声が差し替わると古い読み取りを破棄して作り直す', () => {
    const factory = createFactory();
    const monitor = new LevelMonitor({} as MediaStream, factory.create);
    const first = {} as MediaStream;
    const second = {} as MediaStream;
    monitor.read(first);
    const firstState = factory.readers.get(first)!;
    monitor.read(second);
    expect(firstState.dispose).toHaveBeenCalledTimes(1);
  });
});
