import { TOPIC_CHOICE_COUNT, TOPIC_ID_MAX_LENGTH } from '@tetsuko/shared';
import { z } from 'zod';

export const TOPIC_TEXT_MAX_LENGTH = 100;
/** お題トークの冒頭で司会が 4 択を選べる時間。過ぎたら候補からランダムで決める */
export const TOPIC_CHOICE_MS = 10_000;
export const TOPICS_URL = '/topics.json';

const topicSchema = z.object({
  id: z.string().min(1).max(TOPIC_ID_MAX_LENGTH),
  text: z.string().min(1).max(TOPIC_TEXT_MAX_LENGTH),
});

const topicsFileSchema = z
  .object({ topics: z.array(topicSchema).min(1) })
  .superRefine(({ topics }, ctx) => {
    const seenIds = new Set<string>();
    topics.forEach((topic, index) => {
      if (seenIds.has(topic.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['topics', index, 'id'],
          message: `id が重複しています: ${topic.id}`,
        });
      }
      seenIds.add(topic.id);
    });
  });

export type Topic = z.infer<typeof topicSchema>;

export function parseTopics(json: unknown): Topic[] {
  return topicsFileSchema.parse(json).topics;
}

type FetchFn = (input: string) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

export async function loadTopics(fetchFn: FetchFn): Promise<Topic[]> {
  let response;
  try {
    response = await fetchFn(TOPICS_URL);
  } catch (error) {
    throw new Error(`お題リストの取得に失敗しました（通信エラー）: ${String(error)}`, {
      cause: error,
    });
  }
  if (!response.ok) {
    throw new Error(`お題リストの取得に失敗しました（HTTP ${response.status}）`);
  }
  let json: unknown;
  try {
    json = await response.json();
  } catch (error) {
    throw new Error(`お題リストが正しい JSON ではありません: ${String(error)}`, { cause: error });
  }
  try {
    return parseTopics(json);
  } catch (error) {
    throw new Error(`お題リストの内容が不正です: ${String(error)}`, { cause: error });
  }
}

/** random は 0 以上 1 未満を返す関数 */
export function pickTopic(topics: readonly Topic[], random: () => number): Topic {
  if (topics.length === 0) {
    throw new Error('お題が空です');
  }
  const index = Math.min(Math.floor(random() * topics.length), topics.length - 1);
  return topics[index]!;
}

/** 重複なしで最大 count 件（リストが少なければ全件）。部分 Fisher-Yates */
export function pickTopicChoices(
  topics: readonly Topic[],
  random: () => number,
  count: number = TOPIC_CHOICE_COUNT,
): Topic[] {
  if (topics.length === 0) {
    throw new Error('お題が空です');
  }
  const pool = [...topics];
  const size = Math.min(count, pool.length);
  for (let i = 0; i < size; i++) {
    const j = i + Math.min(Math.floor(random() * (pool.length - i)), pool.length - i - 1);
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, size);
}

export function findTopic(topics: readonly Topic[], id: string): Topic | null {
  return topics.find((topic) => topic.id === id) ?? null;
}
