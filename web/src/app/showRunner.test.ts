import { describe, expect, it, vi } from 'vitest';
import type { PeerMessage } from '@tetsuko/shared';
import type { SegmentKind, TimelineSegment } from '../show/timeline';
import { parseShowSpeed, ShowRunner, type ShowOutputs } from './showRunner';

const TOPICS = [
  { id: 'a', text: 'お題A' },
  { id: 'b', text: 'お題B' },
];

// 実際の構成表と同じ並びを短くしたもの（opening → topic → ending）
const TIMELINE: TimelineSegment[] = [
  { kind: 'opening', durationMs: 1000, label: 'OP' },
  { kind: 'topic', durationMs: 20_000, label: 'お題' },
  { kind: 'ending', durationMs: 1000, label: 'ED' },
];

function createOutputs() {
  const outputs = {
    media: { play: vi.fn(), stopAll: vi.fn() },
    scene: { setCameraCut: vi.fn() },
    entrance: {
      update: vi.fn<(openingElapsedMs: number | null, isBeforeOpening?: boolean) => void>(),
    },
    recognizer: { setEnabled: vi.fn<(isEnabled: boolean) => void>() },
    overlay: { render: vi.fn(), hide: vi.fn() },
    send: vi.fn<(message: PeerMessage) => boolean>(() => true),
    onFinished: vi.fn(),
    onSegmentChange: vi.fn<(kind: SegmentKind) => void>(),
  } satisfies ShowOutputs;
  return outputs;
}

function createHost(speed = 1) {
  const outputs = createOutputs();
  // timeline を差し替えるため、既定の SHOW_TIMELINE ではなく短い構成表を使う
  const runner = new ShowRunner({
    role: 'host',
    topics: TOPICS,
    random: () => 0,
    speed,
    ownProfile: null,
    outputs,
    timeline: TIMELINE,
  });
  return { runner, outputs };
}

function createGuest() {
  const outputs = createOutputs();
  const runner = new ShowRunner({
    role: 'guest',
    topics: TOPICS,
    random: () => 0,
    speed: 1,
    ownProfile: { name: '太郎', title: '', intro: '' },
    outputs,
    timeline: TIMELINE,
  });
  return { runner, outputs };
}

describe('ShowRunner 効果の振り分け', () => {
  it('司会の start で show:segment を送り、OP の音を鳴らす', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    expect(outputs.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'show:segment', index: 0 }),
    );
    expect(outputs.media.play).toHaveBeenCalledWith('opening');
  });

  it('司会のお題トークで show:topic-choices を送る', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.tick(1000);
    expect(outputs.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'show:topic-choices', topicIds: ['a', 'b'] }),
    );
  });

  it('司会の levels で set-camera が scene へ行き、camera メッセージも送られる', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    // 本番と同じく毎フレーム tick してから levels を渡す（OP の間は director が止まる）
    for (let nowMs = 0; nowMs <= 3000; nowMs += 100) {
      runner.tick(nowMs);
      runner.levels(0.5, 0, nowMs);
    }
    expect(outputs.scene.setCameraCut).toHaveBeenCalledWith('host');
    expect(outputs.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'camera', cut: 'host' }),
    );
  });

  it('ゲストの start で guest:profile を送る', () => {
    const { runner, outputs } = createGuest();
    runner.start(0);
    expect(outputs.send).toHaveBeenCalledWith({
      type: 'guest:profile',
      name: '太郎',
      title: '',
      intro: '',
    });
  });

  it('ゲストは camera を受けて scene へ渡す', () => {
    const { runner, outputs } = createGuest();
    runner.start(0);
    runner.receive({ type: 'camera', cut: 'guest', sentAt: 0 }, 10);
    expect(outputs.scene.setCameraCut).toHaveBeenCalledWith('guest');
  });

  it('選択中の画面には候補と選択の残り時間が出て、お題本文はまだない', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.tick(1000);
    expect(outputs.overlay.render).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'topic',
        topicText: null,
        topicChoices: TOPICS,
        choiceRemainingMs: 10_000,
        remainingMs: 21_000,
      }),
    );
  });

  it('司会が選ぶと show:topic を 1 回だけ送り、画面にお題本文が出る', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.tick(1000);
    runner.selectTopic('b', 2000);
    runner.selectTopic('a', 3000);
    const topics = outputs.send.mock.calls.filter(([message]) => message.type === 'show:topic');
    expect(topics.map(([message]) => message)).toEqual([expect.objectContaining({ topicId: 'b' })]);
    runner.tick(3000);
    expect(outputs.overlay.render).toHaveBeenLastCalledWith(
      expect.objectContaining({ topicText: 'お題B', topicChoices: [] }),
    );
  });

  it('選択時間を過ぎたら候補から自動で決まる', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.tick(1000);
    runner.tick(11_000);
    expect(outputs.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'show:topic', topicId: 'a' }),
    );
  });
});

describe('ShowRunner 倍速', () => {
  it('倍速のときは show:segment の残りを実時間に直して送る', () => {
    const { runner, outputs } = createHost(10);
    runner.start(0);
    expect(outputs.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'show:segment', remainingMs: 100 }),
    );
  });
});

describe('ShowRunner reset', () => {
  it('reset で stop-media・wide・オーバーレイ非表示になる', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.reset();
    expect(outputs.media.stopAll).toHaveBeenCalledTimes(1);
    expect(outputs.scene.setCameraCut).toHaveBeenLastCalledWith('wide');
    expect(outputs.overlay.hide).toHaveBeenCalledTimes(1);
  });

  it('reset 後に届いた古いメッセージでは再開しない', () => {
    const { runner, outputs } = createGuest();
    runner.start(0);
    runner.reset();
    outputs.media.play.mockClear();
    runner.receive({ type: 'show:segment', index: 0, remainingMs: 1000, sentAt: 0 }, 10);
    expect(outputs.media.play).not.toHaveBeenCalled();
  });
});

describe('ShowRunner finished', () => {
  it('司会は構成表の最後まで進むと onFinished が 1 回だけ呼ばれる', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.tick(22_000);
    runner.tick(22_100);
    expect(outputs.onFinished).toHaveBeenCalledTimes(1);
  });

  it('ゲストは最後のパートの残りが 0 になると onFinished が 1 回だけ呼ばれる', () => {
    const { runner, outputs } = createGuest();
    runner.start(0);
    runner.receive({ type: 'show:segment', index: 2, remainingMs: 1000, sentAt: 0 }, 0);
    runner.tick(1000);
    runner.tick(1100);
    expect(outputs.onFinished).toHaveBeenCalledTimes(1);
  });

  it('onFinished の中で reset しても状態が上書きされず、以降の tick で再度呼ばれない', () => {
    const { runner, outputs } = createHost();
    outputs.onFinished.mockImplementation(() => runner.reset());
    runner.start(0);
    runner.tick(22_000);
    runner.tick(22_100);
    expect(outputs.onFinished).toHaveBeenCalledTimes(1);
    expect(runner.getDebugInfo()).toBeNull();
  });
});

describe('ShowRunner 補助', () => {
  it('最後のパートの間だけ isInFinalSegment が true', () => {
    const { runner } = createGuest();
    runner.start(0);
    runner.receive({ type: 'show:segment', index: 1, remainingMs: 1000, sentAt: 0 }, 0);
    expect(runner.isInFinalSegment()).toBe(false);
    runner.receive({ type: 'show:segment', index: 2, remainingMs: 1000, sentAt: 0 }, 0);
    expect(runner.isInFinalSegment()).toBe(true);
  });

  it('デバッグ表示用に今のパートとカットを返す', () => {
    const { runner } = createHost();
    runner.start(0);
    expect(runner.getDebugInfo()).toEqual({ segmentLabel: 'OP', cut: 'wide' });
  });
});

describe('parseShowSpeed', () => {
  it.each([
    ['10', 10],
    ['1', 1],
    ['60', 60],
    ['2.5', 2.5],
  ])('開発ビルドで %s は %d になる', (value, expected) => {
    expect(parseShowSpeed(value, true)).toBe(expected);
  });

  it.each([null, '', '0', '0.5', '61', '-3', 'abc', 'Infinity', 'NaN'])(
    '開発ビルドで不正な値 %s は 1 になる',
    (value) => {
      expect(parseShowSpeed(value, true)).toBe(1);
    },
  );

  it('本番ビルドでは有効な値でも 1 になる', () => {
    expect(parseShowSpeed('10', false)).toBe(1);
  });
});

describe('ShowRunner 音声認識の字幕', () => {
  const lastCaption = (outputs: ReturnType<typeof createOutputs>) =>
    outputs.overlay.render.mock.lastCall?.[0].caption;

  it('お題トークの間は音声認識を有効にする', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.tick(1500);
    expect(outputs.recognizer.setEnabled).toHaveBeenLastCalledWith(true);
  });
  it('オープニングの間は音声認識を無効にする', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.tick(100);
    expect(outputs.recognizer.setEnabled).toHaveBeenLastCalledWith(false);
  });
  it('自分の認識結果を自分の役割の字幕にして相手へ送る', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.tick(1500);
    runner.setLocalSpeech('こんにちは', false, 1500);
    runner.tick(1600);
    expect(lastCaption(outputs)).toEqual({ speaker: 'host', rows: ['こんにちは'] });
    expect(outputs.send).toHaveBeenCalledWith({
      type: 'caption:live',
      text: 'こんにちは',
      isFinal: false,
      sentAt: 1500,
    });
  });
  it('相手の認識結果を相手の役割の字幕に出す', () => {
    const { runner, outputs } = createGuest();
    runner.start(0);
    runner.receive({ type: 'show:segment', index: 1, remainingMs: 20_000, sentAt: 0 }, 1000);
    runner.receive({ type: 'caption:live', text: 'ようこそ', isFinal: true, sentAt: 1 }, 1100);
    runner.tick(1200);
    expect(lastCaption(outputs)).toEqual({ speaker: 'host', rows: ['ようこそ'] });
  });
  it('オープニング中は認識結果が届いても台本を優先して出さない', () => {
    const { runner, outputs } = createHost();
    runner.start(0);
    runner.receive({ type: 'caption:live', text: 'ようこそ', isFinal: true, sentAt: 1 }, 10);
    runner.tick(20);
    expect(lastCaption(outputs)).toBeNull();
  });
});

describe('ShowRunner ゲストの入場', () => {
  // OP が 33 秒ある実際に近い構成表
  const LONG_OPENING: TimelineSegment[] = [
    { kind: 'opening', durationMs: 33_000, label: 'OP' },
    { kind: 'greeting', durationMs: 20_000, label: 'ごあいさつ' },
  ];
  function createHostWithLongOpening() {
    const outputs = createOutputs();
    const runner = new ShowRunner({
      role: 'host',
      topics: TOPICS,
      random: () => 0,
      speed: 1,
      ownProfile: null,
      outputs,
      timeline: LONG_OPENING,
    });
    return { runner, outputs };
  }

  it('OP の間は経過時間を毎 tick 渡す', () => {
    const { runner, outputs } = createHostWithLongOpening();
    runner.start(0);

    runner.tick(10_000);

    expect(outputs.entrance.update).toHaveBeenLastCalledWith(10_000, false);
  });

  it('ゲストも自分の時計（司会の残り時間）から同じ経過時間を出す', () => {
    const outputs = createOutputs();
    const runner = new ShowRunner({
      role: 'guest',
      topics: TOPICS,
      random: () => 0,
      speed: 1,
      ownProfile: { name: '太郎', title: '', intro: '' },
      outputs,
      timeline: LONG_OPENING,
    });
    runner.start(0);
    runner.receive({ type: 'show:segment', index: 0, remainingMs: 23_000, sentAt: 0 }, 0);

    runner.tick(0);

    expect(outputs.entrance.update).toHaveBeenLastCalledWith(10_000, false);
  });

  it('OP が終わってごあいさつに入ると null（着席状態）を渡す', () => {
    const { runner, outputs } = createHostWithLongOpening();
    runner.start(0);

    runner.tick(33_500);

    expect(outputs.entrance.update).toHaveBeenLastCalledWith(null, false);
  });

  it('番組の開始前は渡さず、reset で null を渡す', () => {
    const { runner, outputs } = createHostWithLongOpening();
    runner.tick(1000);
    expect(outputs.entrance.update).toHaveBeenLastCalledWith(null, false);

    runner.start(0);
    runner.tick(5000);
    runner.reset();

    expect(outputs.entrance.update).toHaveBeenLastCalledWith(null, false);
  });

  it('OP のカメラパス中は levels で director が動かず、着席完了後は動く', () => {
    const { runner, outputs } = createHostWithLongOpening();
    runner.start(0);
    runner.tick(5000);
    runner.levels(0.5, 0, 5000);
    runner.levels(0.5, 0, 6000);
    expect(outputs.scene.setCameraCut).not.toHaveBeenCalledWith('host');

    runner.tick(20_000);
    runner.levels(0.5, 0, 20_000);
    // 着席の同期から MIN_CUT_HOLD_MS（3 秒）は切り替えない
    runner.levels(0.5, 0, 23_100);

    expect(outputs.scene.setCameraCut).toHaveBeenCalledWith('host');
  });

  it('着席完了の直前までは director の内部カットが wide のまま', () => {
    const { runner } = createHostWithLongOpening();
    runner.start(0);
    runner.tick(17_999);

    expect(runner.getDebugInfo()?.cut).toBe('wide');
  });

  it('着席完了で director の内部カットも guest にそろう', () => {
    const { runner } = createHostWithLongOpening();
    runner.start(0);
    runner.tick(18_000);

    expect(runner.getDebugInfo()?.cut).toBe('guest');
  });

  it('そろえたあと両者が無音のままなら、保持時間が過ぎて wide に戻る', () => {
    const { runner, outputs } = createHostWithLongOpening();
    runner.start(0);
    runner.tick(18_000);
    runner.levels(0, 0, 18_100);
    runner.levels(0, 0, 21_100);

    expect(outputs.scene.setCameraCut).toHaveBeenLastCalledWith('wide');
  });
});

describe('ShowRunner カウントダウン', () => {
  const COUNTDOWN_TIMELINE: TimelineSegment[] = [
    { kind: 'countdown', durationMs: 7000, label: 'カウントダウン' },
    { kind: 'opening', durationMs: 1000, label: 'OP' },
  ];

  function createCountdownHost() {
    const outputs = createOutputs();
    const runner = new ShowRunner({
      role: 'host',
      topics: TOPICS,
      random: () => 0,
      speed: 1,
      ownProfile: null,
      outputs,
      timeline: COUNTDOWN_TIMELINE,
    });
    return { runner, outputs };
  }

  it('経過時間に合わせて声を 1 回ずつ鳴らす', () => {
    const { runner, outputs } = createCountdownHost();
    runner.start(0);
    runner.tick(0);
    runner.tick(16);
    runner.tick(1000);
    expect(outputs.media.play.mock.calls).toEqual([['countdown5sec'], ['countdown4']]);
  });

  it('遅れて追いついた（スキップ・取りこぼし）過去の声は鳴らさない', () => {
    const { runner, outputs } = createCountdownHost();
    runner.start(0);
    runner.tick(3900);
    expect(outputs.media.play).not.toHaveBeenCalled();
  });

  it('手は 5 秒から出て、OP に入ると消える', () => {
    const { runner, outputs } = createCountdownHost();
    runner.start(0);
    runner.tick(4900);
    runner.tick(5000);
    runner.tick(7000);
    const frames = outputs.overlay.render.mock.calls.map(([state]) => state.cueHandFrame);
    expect(frames).toEqual([null, 0, null]);
  });

  it('パートが変わるたびに onSegmentChange を呼ぶ（OP の頭で録画を始めるため）', () => {
    const { runner, outputs } = createCountdownHost();
    runner.start(0);
    runner.tick(1000);
    runner.tick(7000);
    expect(outputs.onSegmentChange.mock.calls).toEqual([['countdown'], ['opening']]);
  });
});

describe('ShowRunner カウントダウンからゲストの入場へ', () => {
  const SHOW: TimelineSegment[] = [
    { kind: 'countdown', durationMs: 7000, label: 'カウントダウン' },
    { kind: 'opening', durationMs: 33_000, label: 'OP' },
    { kind: 'greeting', durationMs: 20_000, label: 'ごあいさつ' },
  ];
  const COUNTDOWN_MS = 7000;

  function createHostWithCountdown() {
    const outputs = createOutputs();
    const runner = new ShowRunner({
      role: 'host',
      topics: TOPICS,
      random: () => 0,
      speed: 1,
      ownProfile: null,
      outputs,
      timeline: SHOW,
    });
    return { runner, outputs };
  }

  it('カウントダウン中は OP の外として、ゲストを袖で待たせる印（isBeforeOpening）を渡す', () => {
    const { runner, outputs } = createHostWithCountdown();
    runner.start(0);

    runner.tick(3000);

    expect(outputs.entrance.update).toHaveBeenLastCalledWith(null, true);
  });

  it('OP に入った瞬間は経過時間 0 で、入場の待機を終える', () => {
    const { runner, outputs } = createHostWithCountdown();
    runner.start(0);

    runner.tick(COUNTDOWN_MS);

    expect(outputs.entrance.update).toHaveBeenLastCalledWith(0, false);
  });

  it('OP の経過時間はカウントダウンの長さを引いた値になる（入場開始 3s は番組開始の 10s）', () => {
    const { runner, outputs } = createHostWithCountdown();
    runner.start(0);

    runner.tick(COUNTDOWN_MS + 3000);

    expect(outputs.entrance.update).toHaveBeenLastCalledWith(3000, false);
  });

  it('OP が終わってごあいさつに入ると着席状態（null, false）に戻る', () => {
    const { runner, outputs } = createHostWithCountdown();
    runner.start(0);

    runner.tick(COUNTDOWN_MS + 33_000);

    expect(outputs.entrance.update).toHaveBeenLastCalledWith(null, false);
  });

  it('カウントダウン中は音声レベルでカットを切り替えない（空の席を映さない）', () => {
    const { runner, outputs } = createHostWithCountdown();
    runner.start(0);
    runner.tick(1000);

    runner.levels(0, 0.9, 1000);
    runner.levels(0, 0.9, 5000);

    expect(outputs.scene.setCameraCut).not.toHaveBeenCalled();
  });

  it('着席完了（OP の 18s）で director の内部カットが guest にそろう', () => {
    const { runner } = createHostWithCountdown();
    runner.start(0);
    runner.tick(COUNTDOWN_MS + 17_999);
    expect(runner.getDebugInfo()?.cut).toBe('wide');

    runner.tick(COUNTDOWN_MS + 18_000);

    expect(runner.getDebugInfo()?.cut).toBe('guest');
  });

  it('reset のあと再 start しても、また着席完了で内部カットをそろえ直す', () => {
    const { runner } = createHostWithCountdown();
    runner.start(0);
    runner.tick(COUNTDOWN_MS + 18_000);
    runner.reset();

    runner.start(100_000);
    runner.tick(100_000 + COUNTDOWN_MS + 18_000);

    expect(runner.getDebugInfo()?.cut).toBe('guest');
  });
});
