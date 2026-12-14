import { describe, expect, it } from 'vitest';
import {
  REDRAW_LIMIT,
  canRedraw,
  consumeRedraw,
  createRedrawState,
  findTopic,
  loadTopics,
  parseTopics,
  pickTopic,
  type Topic,
} from './topics';

const topics: Topic[] = [
  { id: 'a', text: 'A' },
  { id: 'b', text: 'B' },
  { id: 'c', text: 'C' },
];

const okResponse = (body: unknown) => ({
  ok: true,
  status: 200,
  json: async () => body,
});

describe('parseTopics', () => {
  it('accepts a valid list', () => {
    expect(parseTopics({ topics })).toEqual(topics);
  });
  it('rejects an empty array', () => {
    expect(() => parseTopics({ topics: [] })).toThrow();
  });
  it('rejects duplicate ids', () => {
    expect(() => parseTopics({ topics: [topics[0], topics[0]] })).toThrow(/重複/);
  });
  it('rejects an id longer than 64 characters', () => {
    expect(() => parseTopics({ topics: [{ id: 'x'.repeat(65), text: 'A' }] })).toThrow();
  });
  it('rejects empty text', () => {
    expect(() => parseTopics({ topics: [{ id: 'a', text: '' }] })).toThrow();
  });
  it('rejects text longer than 100 characters', () => {
    expect(() => parseTopics({ topics: [{ id: 'a', text: 'あ'.repeat(101) }] })).toThrow();
  });
});

describe('pickTopic', () => {
  it('picks a topic different from excludeId', () => {
    for (const value of [0, 0.34, 0.5, 0.99]) {
      expect(pickTopic(topics, () => value, 'a').id).not.toBe('a');
    }
  });
  it('returns the same topic when only one exists', () => {
    expect(pickTopic([topics[0]!], () => 0.5, 'a').id).toBe('a');
  });
  it('does not overflow when random returns 1', () => {
    expect(pickTopic(topics, () => 1).id).toBe('c');
  });
});

describe('findTopic', () => {
  it('returns null for an unknown id', () => {
    expect(findTopic(topics, 'zzz')).toBeNull();
  });
  it('returns the topic for a known id', () => {
    expect(findTopic(topics, 'b')).toEqual(topics[1]);
  });
});

describe('redraw state', () => {
  it('rejects redraw once the limit is used up', () => {
    let state = createRedrawState();
    for (let i = 0; i < REDRAW_LIMIT; i++) state = consumeRedraw(state);
    expect(canRedraw(state)).toBe(false);
    expect(() => consumeRedraw(state)).toThrow();
  });
});

describe('loadTopics', () => {
  it('returns parsed topics on success', async () => {
    await expect(loadTopics(async () => okResponse({ topics }))).resolves.toEqual(topics);
  });
  it('throws with the status on an HTTP error', async () => {
    const fetchFn = async () => ({ ok: false, status: 404, json: async () => ({}) });
    await expect(loadTopics(fetchFn)).rejects.toThrow(/HTTP 404/);
  });
  it('throws on a network failure', async () => {
    await expect(
      loadTopics(async () => {
        throw new TypeError('offline');
      }),
    ).rejects.toThrow(/通信エラー/);
  });
  it('throws on invalid JSON', async () => {
    const fetchFn = async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('bad json');
      },
    });
    await expect(loadTopics(fetchFn)).rejects.toThrow(/JSON/);
  });
  it('throws on a validation error', async () => {
    await expect(loadTopics(async () => okResponse({ topics: [] }))).rejects.toThrow(/不正/);
  });
});
