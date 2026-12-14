import type { PeerMessage, Role } from '@tetsuko/shared';
import { CameraDirector, type CameraCut } from './cameraDirector';
import { GuestShowClock, HostShowClock, type SegmentPosition } from './showClock';
import { SHOW_TIMELINE, type SegmentKind, type TimelineSegment } from './timeline';
import {
  canRedraw,
  consumeRedraw,
  createRedrawState,
  pickTopic,
  type RedrawState,
  type Topic,
} from './topics';

export type MediaKey = 'opening' | 'eyecatch' | 'ending';

export interface GuestProfile {
  name: string;
  title: string;
  intro: string;
}

export type ShowEvent =
  | { type: 'start'; nowMs: number }
  | { type: 'tick'; nowMs: number }
  | { type: 'peer-message'; message: PeerMessage; nowMs: number }
  | { type: 'redraw'; nowMs: number }
  | { type: 'levels'; hostLevel: number; guestLevel: number; nowMs: number }
  | { type: 'reset' };

export type ShowEffect =
  | { type: 'send'; message: PeerMessage }
  | { type: 'play-media'; key: MediaKey }
  | { type: 'stop-media' }
  | { type: 'set-camera'; cut: CameraCut }
  | { type: 'finished' };

export interface ShowTopicState {
  topicId: string;
  redraw: RedrawState;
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
    director: new CameraDirector(),
    guestProfile: null,
    hasFinished: false,
  };
}

const MEDIA_BY_KIND: Partial<Record<SegmentKind, MediaKey>> = {
  opening: 'opening',
  eyecatch: 'eyecatch',
  ending: 'ending',
};

const noop = (state: ShowState): ShowTransition => ({ state, effects: [] });

function mediaEffects(config: ShowConfig, index: number): ShowEffect[] {
  const kind = config.timeline[index]?.kind;
  const key = kind ? MEDIA_BY_KIND[kind] : undefined;
  return key ? [{ type: 'play-media', key }] : [];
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
    case 'redraw':
      return redraw(state, event.nowMs);
    case 'levels':
      return levels(state, event);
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
  };
  return tick(running, nowMs);
}

function tick(state: ShowState, nowMs: number): ShowTransition {
  return state.role === 'host' ? hostTick(state, nowMs) : guestTick(state, nowMs);
}

function hostTick(state: ShowState, nowMs: number): ShowTransition {
  const result = state.hostClock?.tick(nowMs) ?? null;
  if (result === null) return noop(state);
  if (result === 'finished') {
    return finish(state);
  }
  return enterHostSegment(state, result, nowMs);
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
    ...mediaEffects(config, position.index),
  ];
  let topic = state.topic;
  if (config.timeline[position.index]?.kind === 'topic') {
    const picked = pickTopic(config.topics, config.random);
    topic = { topicId: picked.id, redraw: createRedrawState() };
    effects.push({
      type: 'send',
      message: { type: 'show:topic', topicId: picked.id, sentAt: nowMs },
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
    case 'show:topic': {
      const topic: ShowTopicState = {
        topicId: message.topicId,
        redraw: state.topic?.redraw ?? createRedrawState(0),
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
  const effects = hasChanged ? mediaEffects(state.config, index) : [];
  const finished = guestTick(next, nowMs);
  return { state: finished.state, effects: [...effects, ...finished.effects] };
}

function redraw(state: ShowState, nowMs: number): ShowTransition {
  const { topic, segmentIndex, config } = state;
  if (state.role !== 'host' || !topic || segmentIndex === null) return noop(state);
  if (config.timeline[segmentIndex]?.kind !== 'topic') return noop(state);
  if (!canRedraw(topic.redraw)) return noop(state);

  const picked = pickTopic(config.topics, config.random, topic.topicId);
  return {
    state: { ...state, topic: { topicId: picked.id, redraw: consumeRedraw(topic.redraw) } },
    effects: [{ type: 'send', message: { type: 'show:topic', topicId: picked.id, sentAt: nowMs } }],
  };
}

function levels(
  state: ShowState,
  event: { hostLevel: number; guestLevel: number; nowMs: number },
): ShowTransition {
  if (state.role !== 'host') return noop(state);
  const cut = state.director.update(event);
  if (cut === null) return noop(state);
  return {
    state: { ...state, cut },
    effects: [
      { type: 'set-camera', cut },
      { type: 'send', message: { type: 'camera', cut, sentAt: event.nowMs } },
    ],
  };
}
