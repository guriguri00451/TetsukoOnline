import { describe, expect, it } from 'vitest';
import {
  findTopic,
  loadTopics,
  parseTopics,
  pickTopic,
  pickTopicChoices,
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
  it('picks the topic at the random position', () => {
    expect(pickTopic(topics, () => 0.5).id).toBe('b');
  });
  it('throws when the list is empty', () => {
    expect(() => pickTopic([], () => 0)).toThrow(/空/);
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

describe('pickTopicChoices', () => {
  const many: Topic[] = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
    id,
    text: id.toUpperCase(),
  }));

  it.each([0, 0.3, 0.99, 1])('returns 4 distinct topics (random=%s)', (value) => {
    const ids = pickTopicChoices(many, () => value).map((topic) => topic.id);
    expect(new Set(ids).size).toBe(4);
  });
  it('returns all topics when fewer than 4 exist', () => {
    expect(pickTopicChoices(topics, () => 0)).toHaveLength(3);
  });
  it('throws when the list is empty', () => {
    expect(() => pickTopicChoices([], () => 0)).toThrow(/空/);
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
