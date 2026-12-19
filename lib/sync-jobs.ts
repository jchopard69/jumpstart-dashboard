import type { createSupabaseServiceClient } from "./supabase/server";
import { emptyResult, type SyncResult } from "./sync-account";
import { backoffMs, errorMessage, isRetryable, withTimeout } from "./sync-errors";

type Client = ReturnType<typeof createSupabaseServiceClient>;
export type SyncJob = {
  id: string;
  tenant_id: string;
  social_account_id: string;
  attempts: number;
  max_attempts: number;
};

export function queueEnabled() {
  return process.env.SYNC_QUEUE_ENABLED === "true";
}

export async function enqueueSyncJobs(db: Client, tenantId: string | null, platform: string | null, source = "cron") {
  const { data, error } = await db.rpc("enqueue_sync_jobs", {
    p_tenant: tenantId, p_platform: platform, p_source: source
  });
  if (error) throw error;
  return Number(data);
}

export async function claimSyncJobs(db: Client, limit: number, timeoutMs: number): Promise<SyncJob[]> {
  const { data, error } = await db.rpc("claim_sync_jobs", {
    p_limit: limit, p_lease_seconds: Math.ceil(timeoutMs / 1000) + 30
  });
  if (error) throw error;
  return data ?? [];
}

export function jobOutcome(job: SyncJob, result: SyncResult, now = Date.now()) {
  const retry = result.last_error && isRetryable(result.last_error) && job.attempts < job.max_attempts;
  const updated_at = new Date(now).toISOString();
  return {
    ...result, updated_at, lease_until: null,
    status: retry ? "queued" : result.status,
    finished_at: retry ? null : updated_at,
    ...(retry && { next_attempt_at: new Date(now + backoffMs(job.attempts)).toISOString() })
  };
}

export async function finishSyncJob(db: Client, job: SyncJob, result: SyncResult) {
  const outcome = jobOutcome(job, result);
  // Un ancien worker ne peut pas terminer une tentative reprise par un autre.
  const { error } = await db.from("sync_jobs").update(outcome)
    .eq("id", job.id).eq("status", "running").eq("attempts", job.attempts)
    .gt("lease_until", outcome.updated_at).select("id").single();
  if (error) throw error;
  return outcome.status;
}

export type SyncAttempt = SyncResult & { logId?: string };

export async function processSyncJob(db: Client, job: SyncJob, timeoutMs: number,
  run: (job: SyncJob, signal: AbortSignal, result: SyncAttempt) => Promise<void>) {
  const result: SyncAttempt = emptyResult();
  try {
    await withTimeout(signal => run(job, signal, result), timeoutMs);
  } catch (error) {
    result.status = "failed";
    result.last_error = errorMessage(error);
  }
  const { logId, ...outcome } = result;
  if (logId && outcome.status === "failed") {
    const { error } = await db.from("sync_logs").update({
      status: "failed", error_message: outcome.last_error, finished_at: new Date().toISOString(),
      rows_upserted: outcome.rows_upserted + outcome.posts_upserted
    }).eq("id", logId).eq("status", "running");
    if (error) console.error("Échec de clôture du journal", error.code);
  }
  return finishSyncJob(db, job, outcome);
}
