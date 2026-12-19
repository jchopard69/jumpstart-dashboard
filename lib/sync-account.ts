import { errorMessage, isRetryable } from "./sync-errors";

export type SyncResult = {
  status: "success" | "partial" | "failed";
  rows_upserted: number;
  posts_upserted: number;
  posts_failed: number;
  last_error: string | null;
};

export function emptyResult(): SyncResult {
  return { status: "success", rows_upserted: 0, posts_upserted: 0, posts_failed: 0, last_error: null };
}

export async function upsertPosts<T extends { external_post_id: string }>(
  posts: T[], write: (batch: T[]) => PromiseLike<{ error: unknown }>,
  result = emptyResult(), signal?: AbortSignal
) {
  const unique = [...new Map(posts.map(post => [post.external_post_id, post])).values()];
  async function save(batch: T[]): Promise<void> {
    signal?.throwIfAborted();
    try {
      const { error } = await write(batch);
      if (error) throw error;
      result.posts_upserted += batch.length;
    } catch (error) {
      // Une panne réseau concerne tout le lot. Éviter de multiplier les appels.
      if (batch.length > 1 && !isRetryable(error)) {
        const mid = Math.floor(batch.length / 2);
        await save(batch.slice(0, mid));
        await save(batch.slice(mid));
      } else {
        result.posts_failed += batch.length;
        if (!result.last_error || isRetryable(error)) result.last_error = errorMessage(error);
      }
    }
  }
  for (let i = 0; i < unique.length; i += 100) await save(unique.slice(i, i + 100));
  if (result.posts_failed) result.status = result.posts_upserted || result.rows_upserted ? "partial" : "failed";
  return result;
}
