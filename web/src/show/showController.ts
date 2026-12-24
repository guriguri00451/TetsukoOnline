import type { PeerMessage, Role } from '@tetsuko/shared';
import { CameraDirector, type CameraCut } from './cameraDirector';
import { GuestShowClock, HostShowClock, type SegmentPosition } from './showClock';
import { SHOW_TIMELINE, type SegmentKind, type TimelineSegment } from './timeline';
import { pickTopic, pickTopicChoices, TOPIC_CHOICE_MS, type Topic } from './topics';

export type MediaKey = 'opening' | 'ending';

export interface GuestProfile {
  name: string;
  title: string;
  intro: string;
}

export type ShowEvent =
  | { type: 'start'; nowMs: number }
  | { type: 'tick'; nowMs: number }
  | { type: 'peer-message'; message: PeerMessage; nowMs: number }
  | { type: 'select-topic'; topicId: string; nowMs: number }
  /** 開発用：司会の時計を次のパートの頭まで進める */
  | { type: 'skip-segment'; nowMs: number }
  | { type: 'levels'; hostLevel: number; guestLevel: number; nowMs: number }
  /** 画面のカットを director の外で変えたとき、director の内部カットをそろえる（OP の着席後など） */
  | { type: 'sync-cut'; cut: CameraCut; nowMs: number }
  | { type: 'reset' };

export type ShowEffect =
  | { type: 'send'; message: PeerMessage }
  | { type: 'play-media'; key: MediaKey; fadeInMs?: number; untilShowEndMs?: number }
  | { type: 'stop-media' }
  | { type: 'set-camera'; cut: CameraCut }
  | { type: 'finished' };

export interface ShowTopicState {
  /** 4 択の候補（出た順） */
  choiceIds: readonly string[];
  /** 選ばれたお題。null の間は選択中 */
  chosenId: string | null;
}

export interface ShowConfig {
  topics: readonly Topic[];
  random: () => number;
  timeline: readonly TimelineSegment[];
  /** ?showSpeed 用。司会の時計だけに効く */
  speed: number;
  /** ゲストが start で送る自分のプロフィール */
  ownProfile: GuestProfile | null;
}

/**
 * clock / director は内部状態を持つクラスなので、transitionShow は同じインスタンスを引き継いで更新する。
 * 呼び出し側から見える戻り値は新しい state オブジェクトで、入力の state を再利用しないこと。
 */
export interface ShowState {
  readonly role: Role;
  readonly config: ShowConfig;
  /** idle: start 待ち（初期・reset 後）。reset 後に届いた古いメッセージで再開しないための状態 */
  readonly phase: 'idle' | 'running' | 'finished';
  readonly hostClock: HostShowClock | null;
  readonly guestClock: GuestShowClock;
  readonly segmentIndex: number | null;
  readonly topic: ShowTopicState | null;
  readonly cut: CameraCut;
  /** 司会が最後に camera を送った時刻。定期再送の間隔を測る（ゲスト側は使わない） */
  readonly lastCameraSentMs: number | null;
  readonly director: CameraDirector;
  readonly guestProfile: GuestProfile | null;
  readonly hasFinished: boolean;
}

export interface CreateShowStateOptions {
  role: Role;
  topics: readonly Topic[];
  random: () => number;
  timeline?: readonly TimelineSegment[];
  speed?: number;
  ownProfile?: GuestProfile | null;
}

export interface ShowTransition {
  state: ShowState;
  effects: ShowEffect[];
}

export function createShowState(options: CreateShowStateOptions): ShowState {
  const config: ShowConfig = {
    topics: options.topics,
    random: options.random,
    timeline: options.timeline ?? SHOW_TIMELINE,
    speed: options.speed ?? 1,
    ownProfile: options.ownProfile ?? null,
  };
  return initialState(options.role, config);
}

function initialState(role: Role, config: ShowConfig): ShowState {
  return {
    role,
    config,
    phase: 'idle',
    hostClock: null,
    guestClock: new GuestShowClock(config.timeline),
    segmentIndex: null,
    topic: null,
    cut: 'wide',
    lastCameraSentMs: null,
    director: new CameraDirector(),
    guestProfile: null,
    hasFinished: false,
  };
}

const CLOSING_BGM_FADE_IN_MS = 4_000;

/** 司会が現在のカットを送り直す間隔 */
const CAMERA_RESYNC_INTERVAL_MS = 1_000;

// countdown の声は経過時間で鳴らす（showRunner）ので、ここには入れない
const MEDIA_BY_KIND: Partial<
  Record<SegmentKind, { key: MediaKey; fadeInMs?: number; endsWithShow?: boolean }>
> = {
  opening: { key: 'opening' },
  // 締めに入った合図として OP BGM を再度フェードインし、ending でも置き換えずに最後まで流す。
  // 曲の終わりを番組の終わりに合わせる（曲が長ければ頭を飛ばし、短ければ開始を遅らせる）
  closing: { key: 'opening', fadeInMs: CLOSING_BGM_FADE_IN_MS, endsWithShow: true },
};

// 音源は前のパートから流れ続けているので、止めも鳴らし直しもしない
const CONTINUES_PREVIOUS_MEDIA: ReadonlySet<SegmentKind> = new Set(['ending']);

const noop = (state: ShowState): ShowTransition => ({ state, effects: [] });

function mediaEffects(config: ShowConfig, index: number, remainingMs: number): ShowEffect[] {
  const kind = config.timeline[index]?.kind;
  if (kind && CONTINUES_PREVIOUS_MEDIA.has(kind)) return [];
  const media = kind ? MEDIA_BY_KIND[kind] : undefined;
  // 音のないパートに入ったら前の音を止める（OP の途中でスキップされた場合など）
  if (!media) return [{ type: 'stop-media' }];
  const { endsWithShow, ...play } = media;
  const untilShowEndMs = endsWithShow
    ? remainingMs +
      config.timeline.slice(index + 1).reduce((sum, segment) => sum + segment.durationMs, 0)
    : undefined;
  return [
    { type: 'play-media', ...play, ...(untilShowEndMs === undefined ? {} : { untilShowEndMs }) },
  ];
}

export function transitionShow(state: ShowState, event: ShowEvent): ShowTransition {
  if (event.type === 'reset') return reset(state);
  if (event.type === 'start') return start(state, event.nowMs);
  if (state.phase !== 'running') return noop(state);

  switch (event.type) {
    case 'tick':
      return tick(state, event.nowMs);
    case 'peer-message':
      return peerMessage(state, event.message, event.nowMs);
    case 'select-topic':
      return selectTopic(state, event.topicId, event.nowMs);
    case 'skip-segment':
      return skipSegment(state, event.nowMs);
    case 'levels':
      return levels(state, event);
    case 'sync-cut':
      state.director.syncCut(event.cut, event.nowMs);
      return { state: { ...state, cut: event.cut }, effects: [] };
  }
}

function reset(state: ShowState): ShowTransition {
  return {
    state: initialState(state.role, state.config),
    effects: [{ type: 'stop-media' }, { type: 'set-camera', cut: 'wide' }],
  };
}

function start(state: ShowState, nowMs: number): ShowTransition {
  // 二重 start で時計を巻き戻さない
  if (state.phase !== 'idle') return noop(state);
  const { config } = state;
  if (state.role === 'guest') {
    const effects: ShowEffect[] = config.ownProfile
      ? [{ type: 'send', message: { type: 'guest:profile', ...config.ownProfile } }]
      : [];
    return { state: { ...state, phase: 'running' }, effects };
  }
  const running: ShowState = {
    ...state,
    phase: 'running',
    hostClock: new HostShowClock(nowMs, config.timeline, config.speed),
    // 開始直後はゲストの runner がまだ無いことがあるので、最初の再送は 1 周期あとに回す
    lastCameraSentMs: nowMs,
  };
  return tick(running, nowMs);
}

function tick(state: ShowState, nowMs: number): ShowTransition {
  return state.role === 'host' ? hostTick(state, nowMs) : guestTick(state, nowMs);
}

function hostTick(state: ShowState, nowMs: number): ShowTransition {
  const result = state.hostClock?.tick(nowMs) ?? null;
  if (result === 'finished') return finish(state);
  const entered = result === null ? noop(state) : enterHostSegment(state, result, nowMs);
  const autoSelected = autoSelectTopic(entered.state, nowMs);
  const resynced = resyncCamera(autoSelected.state, nowMs);
  return {
    state: resynced.state,
    effects: [...entered.effects, ...autoSelected.effects, ...resynced.effects],
  };
}

/**
 * camera は切り替わった瞬間にしか送らないので、ゲストが取りこぼすと次の切り替えまでズレたままになる。
 * 今のカットを一定間隔で送り直して、取りこぼしから戻れるようにする（ゲストの set-camera は同じカットなら冪等）
 */
function resyncCamera(state: ShowState, nowMs: number): ShowTransition {
  const last = state.lastCameraSentMs;
  if (last !== null && nowMs - last < CAMERA_RESYNC_INTERVAL_MS) return noop(state);
  return {
    state: { ...state, lastCameraSentMs: nowMs },
    effects: [{ type: 'send', message: { type: 'camera', cut: state.cut, sentAt: nowMs } }],
  };
}

/** 選択時間を過ぎても司会が選ばなかったら、候補からランダムで決める */
function autoSelectTopic(state: ShowState, nowMs: number): ShowTransition {
  const { topic, config } = state;
  if (!topic || topic.chosenId !== null || !state.hostClock) return noop(state);
  const position = state.hostClock.current(nowMs);
  if (position === 'finished') return noop(state);
  const segment = config.timeline[position.index];
  if (segment?.kind !== 'topic') return noop(state);
  if (segment.durationMs - position.remainingMs < TOPIC_CHOICE_MS) return noop(state);

  const candidates = config.topics.filter((item) => topic.choiceIds.includes(item.id));
  return chooseTopic(state, pickTopic(candidates, config.random).id, nowMs);
}

function chooseTopic(state: ShowState, topicId: string, nowMs: number): ShowTransition {
  if (!state.topic) return noop(state);
  return {
    state: { ...state, topic: { ...state.topic, chosenId: topicId } },
    effects: [{ type: 'send', message: { type: 'show:topic', topicId, sentAt: nowMs } }],
  };
}

function finish(state: ShowState): ShowTransition {
  if (state.hasFinished) return noop(state);
  return {
    state: { ...state, phase: 'finished', hasFinished: true },
    effects: [{ type: 'finished' }],
  };
}

function enterHostSegment(
  state: ShowState,
  position: SegmentPosition,
  nowMs: number,
): ShowTransition {
  const { config } = state;
  const effects: ShowEffect[] = [
    {
      type: 'send',
      message: {
        type: 'show:segment',
        index: position.index,
        remainingMs: position.remainingMs,
        sentAt: nowMs,
      },
    },
    ...mediaEffects(config, position.index, position.remainingMs),
  ];
  let topic = state.topic;
  if (config.timeline[position.index]?.kind === 'topic') {
    const choiceIds = pickTopicChoices(config.topics, config.random).map((item) => item.id);
    topic = { choiceIds, chosenId: null };
    effects.push({
      type: 'send',
      message: { type: 'show:topic-choices', topicIds: choiceIds, sentAt: nowMs },
    });
  }
  return { state: { ...state, segmentIndex: position.index, topic }, effects };
}

function guestTick(state: ShowState, nowMs: number): ShowTransition {
  if (state.guestClock.current(nowMs) === 'finished') return finish(state);
  return noop(state);
}

function peerMessage(state: ShowState, message: PeerMessage, nowMs: number): ShowTransition {
  if (state.role === 'host') {
    // 司会が受けてよいのは guest:profile だけ。show:* / camera は司会自身が出す側
    if (message.type !== 'guest:profile') return noop(state);
    const { name, title, intro } = message;
    return { state: { ...state, guestProfile: { name, title, intro } }, effects: [] };
  }
  switch (message.type) {
    case 'show:segment':
      return guestSegment(state, message.index, message.remainingMs, nowMs);
    case 'show:topic-choices':
      return {
        state: { ...state, topic: { choiceIds: message.topicIds, chosenId: null } },
        effects: [],
      };
    case 'show:topic': {
      const topic: ShowTopicState = {
        choiceIds: state.topic?.choiceIds ?? [],
        chosenId: message.topicId,
      };
      return { state: { ...state, topic }, effects: [] };
    }
    case 'camera':
      return {
        state: { ...state, cut: message.cut },
        effects: [{ type: 'set-camera', cut: message.cut }],
      };
    default:
      return noop(state);
  }
}

function guestSegment(
  state: ShowState,
  index: number,
  remainingMs: number,
  nowMs: number,
): ShowTransition {
  if (index >= state.config.timeline.length) return noop(state);
  state.guestClock.receive({ index, remainingMs }, nowMs);
  const hasChanged = index !== state.segmentIndex;
  const next: ShowState = { ...state, segmentIndex: index };
  const effects = hasChanged ? mediaEffects(state.config, index, remainingMs) : [];
  const finished = guestTick(next, nowMs);
  return { state: finished.state, effects: [...effects, ...finished.effects] };
}

function skipSegment(state: ShowState, nowMs: number): ShowTransition {
  if (state.role !== 'host' || !state.hostClock) return noop(state);
  state.hostClock.skipCurrentSegment(nowMs);
  const ticked = tick(state, nowMs);
  return ticked;
}

function selectTopic(state: ShowState, topicId: string, nowMs: number): ShowTransition {
  const { topic, segmentIndex, config } = state;
  if (state.role !== 'host' || !topic || segmentIndex === null) return noop(state);
  if (config.timeline[segmentIndex]?.kind !== 'topic') return noop(state);
  // 一度決めたら変えない。候補にないお題（古いボタンの押下など）も受けない
  if (topic.chosenId !== null || !topic.choiceIds.includes(topicId)) return noop(state);
  return chooseTopic(state, topicId, nowMs);
}

function levels(
  state: ShowState,
  event: { hostLevel: number; guestLevel: number; nowMs: number },
): ShowTransition {
  if (state.role !== 'host') return noop(state);
  const cut = state.director.update(event);
  if (cut === null) return noop(state);
  return {
    state: { ...state, cut, lastCameraSentMs: event.nowMs },
    effects: [
      { type: 'set-camera', cut },
      { type: 'send', message: { type: 'camera', cut, sentAt: event.nowMs } },
    ],
  };
}
