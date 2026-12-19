import { test } from "node:test";
import assert from "node:assert/strict";
import { upsertPosts } from "../lib/sync-account";
import { withTimeout } from "../lib/sync-errors";

const posts = Array.from({ length: 205 }, (_, i) => ({ external_post_id: String(i) }));

test("lots de 100 et déduplication des publications", async () => {
  const sizes: number[] = [];
  const result = await upsertPosts([...posts, posts[0]], async batch => {
    sizes.push(batch.length);
    return { error: null };
  });
  assert.deepEqual(sizes, [100, 100, 5]);
  assert.equal(result.posts_upserted, 205);
});

test("une publication invalide est isolée et comptabilisée", async () => {
  const result = await upsertPosts(posts, async batch => ({
    error: batch.includes(posts[23]) ? "invalide" : null
  }));
  assert.deepEqual(result, { status: "partial", rows_upserted: 0, posts_upserted: 204, posts_failed: 1, last_error: "invalide" });
});

test("le délai interrompt les lots suivants", async () => {
  let calls = 0;
  let work: Promise<unknown> | undefined;
  await assert.rejects(withTimeout(signal => {
    work = upsertPosts(posts, async () => {
      calls++;
      await new Promise(resolve => setTimeout(resolve, 15));
      return { error: null };
    }, undefined, signal);
    return work;
  }, 2), /Timeout/);
  await assert.rejects(work!, /Timeout/);
  assert.equal(calls, 1);
});
