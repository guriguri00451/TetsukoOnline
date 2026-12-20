import { describe, expect, it, vi } from 'vitest';
import { ShowRecording, type RecorderLike } from './showRecording';
import type { ShowOverlayState } from '../ui/showOverlay';
import type { RecordSource } from '../record/compositor';

const track = (kind: string) => ({ kind }) as unknown as MediaStreamTrack;

function setup(options: { audioTracks?: MediaStreamTrack[]; createError?: Error } = {}) {
  const recorder: RecorderLike = {
    start: vi.fn(),
    stop: vi.fn(() => Promise.resolve(new Blob(['x']))),
    discard: vi.fn(),
  };
  const mix = {
    stream: { getAudioTracks: () => options.audioTracks ?? [track('audio')] } as MediaStream,
    addStream: vi.fn(),
  };
  const compositor = {
    captureStream: vi.fn(() => ({ getVideoTracks: () => [track('video')] }) as MediaStream),
    draw: vi.fn(),
  };
  const createRecorder = vi.fn(() => {
    if (options.createError) throw options.createError;
    return recorder;
  });
  const recording = new ShowRecording({ mix, compositor, createRecorder });
  return { recording, recorder, mix, compositor, createRecorder };
}

const openingTelop = { kind: 'opening' } as ShowOverlayState;
const canvas: RecordSource = {
  canvas: {} as HTMLCanvasElement,
  region: { x: 0, y: 0, width: 1280, height: 720 },
};

describe('ShowRecording', () => {
  it('start で自分と相手の音声をミックスに足して録画を始める', () => {
    const { recording, recorder, mix, compositor } = setup();
    const own = {} as MediaStream;
    const remote = {} as MediaStream;
    expect(recording.start([own, remote])).toEqual({ ok: true });
    expect(mix.addStream).toHaveBeenCalledWith(own);
    expect(mix.addStream).toHaveBeenCalledWith(remote);
    expect(compositor.captureStream).toHaveBeenCalledWith(30);
    expect(recorder.start).toHaveBeenCalledTimes(1);
    expect(recording.isActive).toBe(true);
  });

  it('相手の音声がまだ無い（null）ときは足さずに始める', () => {
    const { recording, mix } = setup();
    recording.start([{} as MediaStream, null]);
    expect(mix.addStream).toHaveBeenCalledTimes(1);
  });

  it('レコーダーを作れないと throw せず理由を返し、録画なしになる', () => {
    const { recording } = setup({ createError: new Error('MediaRecorder 非対応') });
    expect(recording.start([])).toEqual({ ok: false, reason: 'MediaRecorder 非対応' });
    expect(recording.isActive).toBe(false);
  });

  it('音声トラックが無いと失敗を返す', () => {
    const { recording, createRecorder } = setup({ audioTracks: [] });
    const result = recording.start([]);
    expect(result.ok).toBe(false);
    expect(createRecorder).not.toHaveBeenCalled();
  });

  it('録画中だけ合成 canvas に描き、現在のテロップを渡す', () => {
    const { recording, compositor } = setup();
    recording.draw(canvas);
    expect(compositor.draw).not.toHaveBeenCalled();
    recording.start([]);
    recording.setTelop(openingTelop);
    recording.draw(canvas);
    expect(compositor.draw).toHaveBeenCalledWith(canvas, openingTelop);
  });

  it('収録中表示は OP のテロップの間だけ isOpening', () => {
    const { recording } = setup();
    expect(recording.getIndicator()).toEqual({ isRecording: false, isOpening: false });
    recording.start([]);
    recording.setTelop(openingTelop);
    expect(recording.getIndicator()).toEqual({ isRecording: true, isOpening: true });
    recording.setTelop(null);
    expect(recording.getIndicator()).toEqual({ isRecording: true, isOpening: false });
  });

  it('stop は Blob を返し、止まり切るまで isActive のまま', async () => {
    const { recording, recorder } = setup();
    let release: (blob: Blob) => void = () => undefined;
    vi.mocked(recorder.stop).mockReturnValue(new Promise<Blob>((resolve) => (release = resolve)));
    recording.start([]);
    const pending = recording.stop();
    expect(recording.isActive).toBe(true);
    release(new Blob(['x']));
    expect(await pending).toBeInstanceOf(Blob);
    expect(recording.isActive).toBe(false);
  });

  it('録画していないときの stop は null', async () => {
    expect(await setup().recording.stop()).toBeNull();
  });

  it('discard は録画を捨てて非アクティブにする', () => {
    const { recording, recorder } = setup();
    recording.start([]);
    recording.discard();
    expect(recorder.discard).toHaveBeenCalledTimes(1);
    expect(recording.isActive).toBe(false);
  });

  it('観戦用のトラックは録画していなくても作れる', () => {
    const { recording, compositor, recorder } = setup();
    const tracks = recording.createBroadcastTracks(24);
    expect(compositor.captureStream).toHaveBeenCalledWith(24);
    expect(tracks.videoTrack).toBeDefined();
    expect(tracks.audioTrack).toBeDefined();
    expect(recorder.start).not.toHaveBeenCalled();
  });

  it('観戦者がいる間は録画していなくても合成 canvas を描く', () => {
    const { recording, compositor } = setup();
    recording.draw(canvas);
    expect(compositor.draw).not.toHaveBeenCalled();
    recording.setBroadcasting(true);
    recording.draw(canvas);
    expect(compositor.draw).toHaveBeenCalledTimes(1);
  });

  it('観戦者がいなくなって録画もしていなければ描かない', () => {
    const { recording, compositor } = setup();
    recording.setBroadcasting(true);
    recording.setBroadcasting(false);
    recording.draw(canvas);
    expect(compositor.draw).not.toHaveBeenCalled();
  });

  it('観戦用の音声トラックが無ければ作成に失敗する', () => {
    const { recording } = setup({ audioTracks: [] });
    expect(() => recording.createBroadcastTracks(30)).toThrow('観戦用の音声トラック');
  });
});
