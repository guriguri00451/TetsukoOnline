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
];
const profile = { name: 'ゲスト', title: '肩書き', intro: '紹介' };
const TOPIC_START_MS = 65_000; // opening 25s + greeting 35s + eyecatch 5s
const LAST_START_MS = 290_000; // ending の開始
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
  it('start sends show:segment(0) and plays opening', () => {
    const { effects } = run(host(), [{ type: 'start', nowMs: START }]);
    expect(effects).toEqual([
      {
        type: 'send',
        message: { type: 'show:segment', index: 0, remainingMs: 25_000, sentAt: START },
      },
      { type: 'play-media', key: 'opening' },
    ]);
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
      { type: 'tick', nowMs: at(25_000) },
    ]);
    expect(sent(effects, 'show:segment')).toHaveLength(2);
  });

  it('plays eyecatch media when the eyecatch segment starts', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(60_000) },
    ]);
    expect(effects).toContainEqual({ type: 'play-media', key: 'eyecatch' });
  });

  it('sends show:topic when the topic segment starts', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(TOPIC_START_MS) },
    ]);
    expect(sent(effects, 'show:topic')).toEqual([
      { type: 'send', message: { type: 'show:topic', topicId: 'a', sentAt: at(TOPIC_START_MS) } },
    ]);
  });

  const inTopic = () =>
    run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(TOPIC_START_MS) },
    ]).state;

  it('redraw picks a different topic once and the second is ignored', () => {
    const first = run(inTopic(), [{ type: 'redraw', nowMs: at(70_000) }]);
    const second = run(first.state, [{ type: 'redraw', nowMs: at(71_000) }]);
    expect(first.effects).toEqual([
      { type: 'send', message: { type: 'show:topic', topicId: 'b', sentAt: at(70_000) } },
    ]);
    expect(second.effects).toEqual([]);
  });

  it('redraw outside the topic segment does nothing', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'redraw', nowMs: at(1_000) },
    ]);
    expect(sent(effects, 'show:topic')).toEqual([]);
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

  it('emits finished exactly once after the last segment', () => {
    const { effects } = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(300_000) },
      { type: 'tick', nowMs: at(301_000) },
    ]);
    expect(effects.filter((e) => e.type === 'finished')).toHaveLength(1);
  });

  it('ignores tick after finished', () => {
    const finished = run(host(), [
      { type: 'start', nowMs: START },
      { type: 'tick', nowMs: at(300_000) },
    ]).state;
    expect(run(finished, [{ type: 'tick', nowMs: at(310_000) }]).effects).toEqual([]);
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
      peer({ type: 'show:segment', index: 0, remainingMs: 25_000, sentAt: 0 }),
      peer({ type: 'show:segment', index: 0, remainingMs: 24_000, sentAt: 0 }),
      peer({ type: 'show:segment', index: 2, remainingMs: 5_000, sentAt: 0 }),
    ]);
    expect(effects.filter((e) => e.type === 'play-media')).toEqual([
      { type: 'play-media', key: 'opening' },
      { type: 'play-media', key: 'eyecatch' },
    ]);
  });

  it('follows camera and show:topic', () => {
    const { state, effects } = run(guest(), [
      { type: 'start', nowMs: START },
      peer({ type: 'show:topic', topicId: 'b', sentAt: 0 }),
      peer({ type: 'camera', cut: 'guest', sentAt: 0 }),
    ]);
    expect(state.topic?.topicId).toBe('b');
    expect(effects).toContainEqual({ type: 'set-camera', cut: 'guest' });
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
      peer({ type: 'show:segment', index: 6, remainingMs: 10_000, sentAt: 0 }, at(LAST_START_MS)),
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
