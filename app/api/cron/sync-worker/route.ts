import { NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { claimSyncJobs, processSyncJob, queueEnabled } from "@/lib/sync-jobs";
import { afterSync, runAccountSync } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function positive(value: string | undefined, fallback: number, max: number) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback;
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Accès refusé" }, { status: 401 });
  }
  if (!queueEnabled()) return NextResponse.json({ disabled: true });
  const db = createSupabaseServiceClient();
  const limit = positive(process.env.SYNC_WORKER_BATCH_SIZE, 3, 10);
  const timeout = positive(process.env.SYNC_ACCOUNT_TIMEOUT_MS, 90000, 240000);
  const jobs = await claimSyncJobs(db, limit, timeout);
  const results = await Promise.allSettled(jobs.map(job => processSyncJob(db, job, timeout, runAccountSync)));
  const completed = jobs.filter((_, i) => {
    const result = results[i];
    return result.status === "fulfilled" && ["success", "partial"].includes(result.value);
  });
  const tenants = new Set(completed.map(job => job.tenant_id));
  await Promise.all([...tenants].map(tenantId => afterSync(tenantId, db,
    completed.filter(job => job.tenant_id === tenantId).map(job => job.social_account_id)
  )));
  const errors = results.filter(r => r.status === "rejected").length;
  return NextResponse.json({ claimed: jobs.length, completed: completed.length, errors }, { status: errors ? 500 : 200 });
}

export const POST = GET;
