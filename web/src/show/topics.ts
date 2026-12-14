import { TOPIC_ID_MAX_LENGTH } from '@tetsuko/shared';
import { z } from 'zod';

export const TOPIC_TEXT_MAX_LENGTH = 100;
// 仮。SPEC 6.1「司会は 1 回だけ引き直せる（仮）」
export const REDRAW_LIMIT = 1;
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

/** random は 0 以上 1 未満を返す関数。excludeId と違うお題を選ぶ（候補が 1 件ならそれを返す）。 */
export function pickTopic(
  topics: readonly Topic[],
  random: () => number,
  excludeId?: string,
): Topic {
  if (topics.length === 0) {
    throw new Error('お題が空です');
  }
  const candidates = topics.filter((topic) => topic.id !== excludeId);
  const pool = candidates.length > 0 ? candidates : topics;
  const index = Math.min(Math.floor(random() * pool.length), pool.length - 1);
  return pool[index]!;
}

export function findTopic(topics: readonly Topic[], id: string): Topic | null {
  return topics.find((topic) => topic.id === id) ?? null;
}

export interface RedrawState {
  readonly remaining: number;
}

export function createRedrawState(limit: number = REDRAW_LIMIT): RedrawState {
  return { remaining: limit };
}

export function canRedraw(state: RedrawState): boolean {
  return state.remaining > 0;
}

/** 残り 0 のときは例外。呼び出し側は canRedraw で先に確認する。 */
export function consumeRedraw(state: RedrawState): RedrawState {
  if (!canRedraw(state)) {
    throw new Error('引き直しの残り回数がありません');
  }
  return { remaining: state.remaining - 1 };
}
