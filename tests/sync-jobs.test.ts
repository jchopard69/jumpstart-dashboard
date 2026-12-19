import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { claimSyncJobs, enqueueSyncJobs, jobOutcome, processSyncJob } from "../lib/sync-jobs";
import { emptyResult } from "../lib/sync-account";
import { backoffMs, isRetryable } from "../lib/sync-errors";

const sql = readFileSync("supabase/migrations/0014_sync_jobs.sql", "utf8").replace(/\s+/g, " ");
const job = { id: "1", attempts: 1, max_attempts: 3, tenant_id: "t", social_account_id: "a" };
type Client = Parameters<typeof claimSyncJobs>[0];

test("la contrainte active et la réservation SQL protègent les appels concurrents", async () => {
  assert.match(sql, /unique index sync_jobs_active on public.sync_jobs\(social_account_id\) where status in \('queued','running'\)/);
  assert.match(sql, /on conflict .* do nothing/);
  assert.match(sql, /limit greatest\(0,p_limit\) for update skip locked/);
  const pending = new Set<string>();
  const db = { rpc(name: string, args: Record<string, unknown>) {
    if (name === "enqueue_sync_jobs") {
      const size = pending.size;
      return { data: pending.add(job.id).size - size };
    }
    assert.equal(name, "claim_sync_jobs");
    assert.deepEqual(args, { p_limit: 3, p_lease_seconds: 120 });
    return { data: pending.delete(job.id) ? [job] : [] };
  } } as unknown as Client;
  assert.deepEqual(await Promise.all([1, 2].map(() => enqueueSyncJobs(db, null, null))), [1, 0]);
  assert.deepEqual(await Promise.all([1, 2].map(() => claimSyncJobs(db, 3, 90000))), [[job], []]);
});

test("reprise des baux expirés avant réservation et arrêt à la dernière tentative", () => {
  assert.match(sql, /case when attempts < max_attempts then 'queued' else 'failed' end.*lease_until <= now\(\).*return query.*attempts=j.attempts\+1/);
  const failed = { ...emptyResult(), status: "failed" as const, last_error: "HTTP 429" };
  assert.equal(jobOutcome({ ...job, attempts: 3 }, failed).status, "failed");
  assert.equal(jobOutcome(job, failed, 0).next_attempt_at, new Date(60000).toISOString());
});

test("attente exponentielle bornée et authentification expirée définitive", () => {
  assert.deepEqual([1, 2, 99].map(backoffMs), [60000, 120000, 3600000]);
  for (const e of [{ status: 429 }, { statusCode: 429, message: "Quota" }, "fetch failed", "timeout"]) assert.ok(isRetryable(e));
  assert.equal(isRetryable("access token expired"), false);
  assert.equal(jobOutcome(job, { ...emptyResult(), status: "failed", last_error: "401 token expired" }).status, "failed");
});

test("le worker libère le bail après expiration du délai et vérifie la tentative", async () => {
  const filters = new Map();
  const query = {
    update(value: { lease_until: unknown }) { assert.equal(value.lease_until, null); return this; },
    eq(key: string, value: unknown) { filters.set(key, value); return this; },
    gt() { return this; }, select() { return this; }, single() { return { error: null }; }
  };
  const db = { from: () => query } as unknown as Client;
  assert.equal(await processSyncJob(db, job, 2, () => new Promise(() => {})), "queued");
  assert.equal(filters.get("attempts"), 1);
  assert.equal(filters.get("status"), "running");
});
