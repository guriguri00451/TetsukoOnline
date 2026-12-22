import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MEDIA_KEYS,
  MediaPlayer,
  parseMediaConfig,
  type MediaConfig,
  type MediaFetchFn,
} from './media';

const validConfig: MediaConfig = {
  opening: '/audio/op.wav',
  ending: '/audio/ending.wav',
  countdown: '/audio/countdown.wav',
};

describe('parseMediaConfig', () => {
  it('すべてのキーが同一オリジンの絶対パスなら受け付ける', () => {
    expect(parseMediaConfig(validConfig)).toEqual(validConfig);
  });

  it('キーが欠けていると拒否する', () => {
    expect(() => parseMediaConfig({ opening: '/a.wav' })).toThrow();
  });

  it.each(['http://example.com/a.wav', 'https://example.com/a.wav', '//host/x', 'audio/x.wav'])(
    '%s は拒否する',
    (value) => {
      expect(() => parseMediaConfig({ ...validConfig, opening: value })).toThrow();
    },
  );
});

function createFakeAudioContext() {
  const sources: {
    buffer: unknown;
    onended: (() => void) | null;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }[] = [];
  const gains: {
    gain: {
      setValueAtTime: ReturnType<typeof vi.fn>;
      linearRampToValueAtTime: ReturnType<typeof vi.fn>;
    };
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }[] = [];
  const context = {
    destination: {},
    currentTime: 10,
    createGain: vi.fn(() => {
      const node = {
        gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(node);
      return node;
    }),
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => ({
      byteLength: data.byteLength,
      duration: 10,
    })),
    createBufferSource: vi.fn(() => {
      const source = {
        buffer: null as unknown,
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      sources.push(source);
      return source;
    }),
  };
  return {
    context: context as unknown as AudioContext,
    sources,
    gains,
    decodeAudioData: context.decodeAudioData,
  };
}

const okFetch: MediaFetchFn = async () => ({
  ok: true,
  status: 200,
  arrayBuffer: async () => new ArrayBuffer(8),
});

describe('MediaPlayer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('未読み込みのキーを play しても何も起きない', () => {
    const { context, sources } = createFakeAudioContext();
    new MediaPlayer(context, validConfig).play('opening');
    expect(sources).toHaveLength(0);
  });

  it('play は前の音を止めてから新しい音を鳴らす', async () => {
    const { context, sources } = createFakeAudioContext();
    const player = new MediaPlayer(context, validConfig);
    await player.load(okFetch);

    player.play('opening');
    player.play('ending');

    expect(sources).toHaveLength(2);
    expect(sources[0]?.stop).toHaveBeenCalledOnce();
    expect(sources[1]?.start).toHaveBeenCalledOnce();
  });

  it('fadeInMs を渡すと 0 から 1 へ線形に上げる GainNode 経由で鳴らす', async () => {
    const { context, sources, gains } = createFakeAudioContext();
    const player = new MediaPlayer(context, validConfig);
    await player.load(okFetch);

    player.play('opening', { fadeInMs: 4_000 });

    expect(gains[0]?.gain.setValueAtTime).toHaveBeenCalledWith(0, 10);
    expect(gains[0]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 14);
    expect(sources[0]?.connect).toHaveBeenCalledWith(gains[0]);
  });

  it('endsInMs より曲が長いときは頭を飛ばして終わりを合わせる', async () => {
    const { context, sources } = createFakeAudioContext();
    const player = new MediaPlayer(context, validConfig);
    await player.load(okFetch);

    player.play('opening', { endsInMs: 7_000 });

    expect(sources[0]?.start).toHaveBeenCalledWith(10, 3);
  });

  it('endsInMs より曲が短いときは開始を遅らせて終わりを合わせる', async () => {
    const { context, sources } = createFakeAudioContext();
    const player = new MediaPlayer(context, validConfig);
    await player.load(okFetch);

    player.play('opening', { endsInMs: 12_000 });

    expect(sources[0]?.start).toHaveBeenCalledWith(12, 0);
  });

  it('フェード中の音を stopAll / 置き換えしたら GainNode も外す', async () => {
    const { context, gains } = createFakeAudioContext();
    const player = new MediaPlayer(context, validConfig);
    await player.load(okFetch);
    player.play('opening', { fadeInMs: 4_000 });

    player.play('ending');

    expect(gains[0]?.disconnect).toHaveBeenCalledOnce();
  });

  it('stopAll は再生中の音を止める', async () => {
    const { context, sources } = createFakeAudioContext();
    const player = new MediaPlayer(context, validConfig);
    await player.load(okFetch);
    player.play('ending');

    player.stopAll();

    expect(sources[0]?.stop).toHaveBeenCalledOnce();
  });

  it('読み込みに失敗したキーは warn して無音のまま、他のキーは読み込める', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { context, sources } = createFakeAudioContext();
    const player = new MediaPlayer(context, validConfig);
    const partlyBrokenFetch: MediaFetchFn = async (url) =>
      url === validConfig.opening
        ? { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }
        : okFetch(url);

    await player.load(partlyBrokenFetch);
    player.play('opening');
    player.play('ending');

    expect(warn).toHaveBeenCalledOnce();
    expect(sources).toHaveLength(1);
  });

  it('fetch が例外を投げても load は reject しない', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { context } = createFakeAudioContext();
    const player = new MediaPlayer(context, validConfig);

    await expect(
      player.load(async () => {
        throw new Error('network down');
      }),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(MEDIA_KEYS.length);
  });
});
