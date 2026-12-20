import type { PeerMessage } from '@tetsuko/shared';
import { describe, expect, it } from 'vitest';
import {
  createShowState,
  transitionShow,
  type ShowEffect,
  type ShowEvent,
  type ShowState,
} from './showController';
import type { Topic } from './topics';

const topics: Topic[] = [
  { id: 'a', text: 'A' },
  { id: 'b', text: 'B' },
  { id: 'c', text: 'C' },
  { id: 'd', text: 'D' },
  { id: 'e', text: 'E' },
];
const profile = { name: 'ゲスト', title: '肩書き', intro: '紹介' };
const OPENING_START_MS = 7_000; // countdown 7s
const TOPIC_START_MS = 85_000; // countdown 7s + opening 33s + greeting 45s
const CHOICE_MS = 10_000; // TOPIC_CHOICE_MS
const LAST_START_MS = 177_000; // ending の開始
const START = 1_000;

function host(): ShowState {
  return createShowState({ role: 'host', topics, random: () => 0 });
}
function guest(): ShowState {
  return createShowState({ role: 'guest', topics, random: () => 0, ownProfile: profile });
}

function run(state: ShowState, events: ShowEvent[]) {
  let current = state;
  const effects: ShowEffect[] = [];
  for (const event of events) {
    const result = transitionShow(current, event);
    current = result.state;
    effects.push(...result.effects);
  }
  return { state: current, effects };
}

const sent = (effects: ShowEffect[], type: PeerMessage['type']) =>
  effects.filter((e) => e.type === 'send' && e.message.type === type);
const at = (offsetMs: number) => START + offsetMs;
const peer = (message: PeerMessage, nowMs = START): ShowEvent => ({
  type: 'peer-message',
  message,
  nowMs,
});

describe('host', () => {
  it('start sends show:segment(0) for the countdown and plays no BGM', () => {
    const { effects } = run(host(), [{ type: 'start', nowMs: START }]);
    expect(effects).toEqual([
      {
        type: 'send',
        message: { type: 'show:segment', index: 0, remainingMs: 7_000, sentAt: START },
      },
      { type: 'stop-media' },
    ]);
  });

  it('plays opening when the countdown ends', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(OPENING_START_MS) },
    ]);
    expect(effects).toContainEqual({ type: 'play-media', key: 'opening' });
  });

  it('sends show:segment only once per segment', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(1_000) },
      { type: 'tick', nowMs: at(2_000) },
    ]);
    expect(sent(effects, 'show:segment')).toHaveLength(1);
  });

  it('sends the next show:segment when the segment changes', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(OPENING_START_MS) },
    ]);
    expect(sent(effects, 'show:segment')).toHaveLength(2);
  });

  const inTopic = () =>
    run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(TOPIC_START_MS) },
    ]);

  it('sends 4 distinct show:topic-choices when the topic segment starts', () => {
    const { effects } = inTopic();
    expect(sent(effects, 'show:topic-choices')).toEqual([
      {
        type: 'send',
        message: {
          type: 'show:topic-choices',
          topicIds: ['a', 'b', 'c', 'd'],
          sentAt: at(TOPIC_START_MS),
        },
      },
    ]);
    expect(sent(effects, 'show:topic')).toEqual([]);
  });

  it('select-topic sends show:topic for a candidate and ignores a second choice', () => {
    const first = run(inTopic().state, [
      { type: 'select-topic', topicId: 'c', nowMs: at(TOPIC_START_MS + 3_000) },
    ]);
    const second = run(first.state, [
      { type: 'select-topic', topicId: 'a', nowMs: at(TOPIC_START_MS + 4_000) },
    ]);
    expect(first.effects).toEqual([
      {
        type: 'send',
        message: { type: 'show:topic', topicId: 'c', sentAt: at(TOPIC_START_MS + 3_000) },
      },
    ]);
    expect(first.state.topic?.chosenId).toBe('c');
    expect(second.effects).toEqual([]);
  });

  it('select-topic ignores an id that is not a candidate', () => {
    const { effects } = run(inTopic().state, [
      { type: 'select-topic', topicId: 'e', nowMs: at(TOPIC_START_MS + 1_000) },
    ]);
    expect(effects).toEqual([]);
  });

  it('picks one of the candidates automatically after the choice time', () => {
    const before = run(inTopic().state, [
      { type: 'tick', nowMs: at(TOPIC_START_MS + CHOICE_MS - 1) },
    ]);
    const after = run(before.state, [{ type: 'tick', nowMs: at(TOPIC_START_MS + CHOICE_MS) }]);
    expect(sent(before.effects, 'show:topic')).toEqual([]);
    expect(sent(after.effects, 'show:topic')).toEqual([
      {
        type: 'send',
        message: { type: 'show:topic', topicId: 'a', sentAt: at(TOPIC_START_MS + CHOICE_MS) },
      },
    ]);
  });

  it('does not auto-pick again once the host has chosen', () => {
    const chosen = run(inTopic().state, [
      { type: 'select-topic', topicId: 'b', nowMs: at(TOPIC_START_MS + 1_000) },
      { type: 'tick', nowMs: at(TOPIC_START_MS + CHOICE_MS + 1_000) },
    ]);
    expect(sent(chosen.effects, 'show:topic')).toHaveLength(1);
  });

  it('select-topic outside the topic segment does nothing', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'select-topic', topicId: 'a', nowMs: at(1_000) },
    ]);
    expect(sent(effects, 'show:topic')).toEqual([]);
  });

  it('skip-segment moves the host to the next segment and stops the media', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'skip-segment', nowMs: at(1_000) },
      { type: 'skip-segment', nowMs: at(1_000) },
    ]);
    expect(sent(effects, 'show:segment').map((e) => e.type === 'send' && e.message)).toContainEqual(
      expect.objectContaining({ index: 2, remainingMs: 45_000 }),
    );
    expect(effects).toContainEqual({ type: 'stop-media' });
  });

  it('skip-segment from the greeting reaches the topic choices', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'skip-segment', nowMs: at(1_000) },
      { type: 'skip-segment', nowMs: at(1_000) },
      { type: 'skip-segment', nowMs: at(1_000) },
    ]);
    expect(sent(effects, 'show:topic-choices')).toHaveLength(1);
  });

  it('skip-segment on the last segment does not break the show', () => {
    const state = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(LAST_START_MS) },
    ]).state;
    const { effects } = run(state, [{ type: 'skip-segment', nowMs: at(LAST_START_MS + 1_000) }]);
    expect(effects.filter((e) => e.type === 'finished')).toHaveLength(1);
  });

  it('host resends the current cut periodically so a guest that missed it recovers', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'levels', hostLevel: 0.5, guestLevel: 0, nowMs: at(0) },
      { type: 'levels', hostLevel: 0.5, guestLevel: 0, nowMs: at(1_000) },
      { type: 'tick', nowMs: at(1_500) },
      { type: 'tick', nowMs: at(2_100) },
    ]);
    const cameras = sent(effects, 'camera').map((e) => (e.type === 'send' ? e.message : null));
    expect(cameras).toEqual([
      { type: 'camera', cut: 'host', sentAt: at(1_000) },
      { type: 'camera', cut: 'host', sentAt: at(2_100) },
    ]);
  });

  it('host does not resend the camera before the interval elapses', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(500) },
    ]);
    expect(sent(effects, 'camera')).toHaveLength(0);
  });

  it('levels produce set-camera and camera send', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'levels', hostLevel: 0.5, guestLevel: 0, nowMs: at(0) },
      { type: 'levels', hostLevel: 0.5, guestLevel: 0, nowMs: at(1_000) },
    ]);
    expect(effects).toContainEqual({ type: 'set-camera', cut: 'host' });
    expect(sent(effects, 'camera')).toHaveLength(1);
  });

  it('keeps guest:profile and ignores show:segment from the guest', () => {
    const { state, effects } = run(host(), [
      { type: 'start', nowMs: START },
      peer({ type: 'show:segment', index: 3, remainingMs: 1, sentAt: 0 }),
      peer({ type: 'guest:profile', ...profile }),
    ]);
    expect(state.guestProfile).toEqual(profile);
    expect(state.segmentIndex).toBe(0);
    expect(effects.filter((e) => e.type === 'set-camera')).toEqual([]);
  });

  it('ignores show:topic from the guest', () => {
    const { state } = run(inTopic().state, [
      peer({ type: 'show:topic', topicId: 'e', sentAt: 0 }, at(TOPIC_START_MS + 1_000)),
    ]);
    expect(state.topic?.chosenId).toBeNull();
  });

  it('emits finished exactly once after the last segment', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(187_000) },
      { type: 'tick', nowMs: at(188_000) },
    ]);
    expect(effects.filter((e) => e.type === 'finished')).toHaveLength(1);
  });

  it('ignores tick after finished', () => {
    const finished = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(187_000) },
    ]).state;
    expect(run(finished, [{ type: 'tick', nowMs: at(189_000) }]).effects).toEqual([]);
  });
});

describe('guest', () => {
  it('start sends own guest:profile', () => {
    const { effects } = run(guest(), [{ type: 'start', nowMs: START }]);
    expect(effects).toEqual([{ type: 'send', message: { type: 'guest:profile', ...profile } }]);
  });

  it('plays media only when the received index changes', () => {
    const { effects } = run(guest(), [
      { type: 'start', nowMs: START },
      peer({ type: 'show:segment', index: 0, remainingMs: 7_000, sentAt: 0 }),
      peer({ type: 'show:segment', index: 1, remainingMs: 33_000, sentAt: 0 }),
      peer({ type: 'show:segment', index: 1, remainingMs: 24_000, sentAt: 0 }),
      peer({ type: 'show:segment', index: 5, remainingMs: 10_000, sentAt: 0 }),
    ]);
    expect(effects.filter((e) => e.type === 'play-media')).toEqual([
      { type: 'play-media', key: 'opening' },
      { type: 'play-media', key: 'ending' },
    ]);
  });

  it('遅れて closing から受け取っても OP BGM のフェードインを 1 回だけ鳴らす', () => {
    const { effects } = run(guest(), [
      { type: 'start', nowMs: START },
      peer({ type: 'show:segment', index: 4, remainingMs: 15_000, sentAt: 0 }),
      peer({ type: 'show:segment', index: 4, remainingMs: 14_000, sentAt: 0 }),
    ]);
    expect(effects.filter((e) => e.type === 'play-media' || e.type === 'stop-media')).toEqual([
      { type: 'play-media', key: 'opening', fadeInMs: 4_000 },
    ]);
  });

  it('follows camera, show:topic-choices and show:topic', () => {
    const { state, effects } = run(guest(), [
      { type: 'start', nowMs: START },
      peer({ type: 'show:topic-choices', topicIds: ['a', 'b'], sentAt: 0 }),
      peer({ type: 'show:topic', topicId: 'b', sentAt: 0 }),
      peer({ type: 'camera', cut: 'guest', sentAt: 0 }),
    ]);
    expect(state.topic).toEqual({ choiceIds: ['a', 'b'], chosenId: 'b' });
    expect(effects).toContainEqual({ type: 'set-camera', cut: 'guest' });
  });

  it('ignores skip-segment', () => {
    const { effects } = run(guest(), [
      { type: 'start', nowMs: START },
      { type: 'skip-segment', nowMs: at(1_000) },
    ]);
    expect(effects).toHaveLength(1); // start の guest:profile 送信のみ
  });

  it('ignores guest:profile and levels', () => {
    const { effects } = run(guest(), [
      { type: 'start', nowMs: START },
      peer({ type: 'guest:profile', ...profile }),
      { type: 'levels', hostLevel: 0.5, guestLevel: 0, nowMs: at(5_000) },
    ]);
    expect(effects).toHaveLength(1); // start の guest:profile 送信のみ
  });

  it('emits finished when the last segment reaches 0', () => {
    const { effects } = run(guest(), [
      { type: 'start', nowMs: START },
      peer({ type: 'show:segment', index: 5, remainingMs: 10_000, sentAt: 0 }, at(LAST_START_MS)),
      { type: 'tick', nowMs: at(LAST_START_MS + 10_000) },
    ]);
    expect(effects.filter((e) => e.type === 'finished')).toHaveLength(1);
  });
});

describe('reset', () => {
  it.each([host, guest])('stops media and returns to wide, then ignores stale messages', (make) => {
    const reset = run(make(), [{ type: 'start', nowMs: START }, { type: 'reset' }]);
    expect(reset.effects).toContainEqual({ type: 'stop-media' });
    expect(reset.effects).toContainEqual({ type: 'set-camera', cut: 'wide' });

    const after = run(reset.state, [
      peer({ type: 'show:segment', index: 0, remainingMs: 1, sentAt: 0 }),
      peer({ type: 'guest:profile', ...profile }),
      { type: 'tick', nowMs: at(10_000) },
    ]);
    expect(after.effects).toEqual([]);
    expect(after.state.guestProfile).toBeNull();
  });

  it('clears topic and profile', () => {
    const { state } = run(host(), [
      { type: 'start', nowMs: START },
      peer({ type: 'guest:profile', ...profile }),
      { type: 'tick', nowMs: at(TOPIC_START_MS) },
      { type: 'reset' },
    ]);
    expect(state.topic).toBeNull();
    expect(state.guestProfile).toBeNull();
    expect(state.cut).toBe('wide');
  });
});
