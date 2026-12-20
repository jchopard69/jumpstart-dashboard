import type { createSupabaseServiceClient } from "./supabase/server";
import { PLATFORM_LABELS, type Platform } from "./types";

type Client = ReturnType<typeof createSupabaseServiceClient>;
type Tenant = { id: string; name: string };
type Account = {
  id: string;
  tenant_id: string;
  platform: string;
  account_name: string | null;
  auth_status: string;
  token_expires_at: string | null;
  last_error: string | null;
};
type Job = {
  id: string;
  tenant_id: string;
  social_account_id: string | null;
  platform?: string;
  status: "queued" | "running" | "failed" | "partial" | "success";
  started_at: string | null;
  finished_at: string | null;
  lease_until?: string | null;
  attempts?: number;
  max_attempts?: number;
  next_attempt_at?: string;
  last_error: string | null;
};

function platformName(value: string) {
  return PLATFORM_LABELS[value as Platform] ?? value;
}

export function buildSyncQueueSummary(jobs: Job[], accounts: Account[], tenants: Tenant[], now: Date) {
  const names = new Map(tenants.map(t => [t.id, t.name]));
  const byId = new Map(accounts.map(a => [a.id, a]));
  const counts = { pending: 0, running: 0, partial: 0, failed: 0, success: 0 };
  let blocked = 0;
  const watchJobs = jobs.flatMap(job => {
    counts[job.status === "queued" ? "pending" : job.status]++;
    const running = job.status === "running";
    const expired = running && Date.parse(job.lease_until ?? "") < now.getTime();
    const stale = running && !job.finished_at && Date.parse(job.started_at ?? "") < now.getTime() - 30 * 60000;
    const blockedReason = expired ? "Bail expiré" : stale ? "Plus de 30 min sans fin" : null;
    if (blockedReason) blocked++;
    const retry = (job.attempts ?? 0) > (running ? 1 : 0) && (running || job.status === "queued");
    if (!blockedReason && !retry && job.status !== "partial" && job.status !== "failed") return [];
    const account = byId.get(job.social_account_id ?? "");
    return [{
      ...job,
      blockedReason,
      tenantName: names.get(job.tenant_id) ?? job.tenant_id,
      platform: platformName(account?.platform ?? job.platform ?? "Réseau inconnu"),
      accountName: account?.account_name || job.social_account_id || "Compte inconnu",
    }];
  });
  watchJobs.sort((a, b) => Number(!!b.blockedReason) - Number(!!a.blockedReason));
  return { counts, blocked, watchJobs };
}

export function buildTokenReconnectAlerts(accounts: Account[], tenants: Tenant[], now: Date) {
  const names = new Map(tenants.map(t => [t.id, t.name]));
  const alerts = accounts.flatMap(account => {
    const { tenant_id: tenantId, auth_status: authStatus, platform } = account;
    const remaining = Date.parse(account.token_expires_at ?? "") - now.getTime();
    const authError = /token|jeton|oauth|authentica|authentifi|unauthori[sz]ed|invalid[_ ]grant|invalid credentials|\b401\b/i.test(account.last_error ?? "");
    let reason: string;
    if (authStatus === "revoked") reason = "Accès révoqué";
    else if (authStatus === "expired" || remaining <= 0) reason = "Token expiré";
    else if (authError || authStatus === "error") reason = "Erreur d’authentification";
    else if (authStatus !== "active") reason = "Connexion inactive";
    else if (remaining <= 7 * 86400000) reason = "Expiration dans les 7 prochains jours";
    else return [];
    const severity = authStatus === "active" && remaining > 0 && !authError ? "warning" as const : "critical" as const;
    return [{
      tenantId, tenantName: names.get(tenantId) ?? tenantId,
      accountId: account.id, accountName: account.account_name || account.id,
      platform, authStatus, severity, reason,
      actionLabel: `Reconnecter le compte ${platformName(platform)}`,
      href: `/admin/clients/${tenantId}`,
    }];
  });
  return alerts.sort((a, b) => a.severity.localeCompare(b.severity));
}

// Parcourir aussi les pages anciennes pour retrouver les exécutions bloquées.
async function readRows<T>(client: Client, table: string, columns: string) {
  const rows: T[] = [];
  const size = 1000;
  while (true) {
    const { data, error } = await client.from(table).select(columns).order("id").range(rows.length, rows.length + size - 1);
    if (error) return { rows: [], error };
    rows.push(...(data as T[]));
    if (data.length < size) return { rows, error: null };
  }
}

export async function fetchAdminSyncHealth(client: Client, now: Date) {
  const [accounts, tenants, jobs] = await Promise.all([
    readRows<Account>(client, "social_accounts", "id,tenant_id,platform,account_name,auth_status,token_expires_at,last_error"),
    readRows<Tenant>(client, "tenants", "id,name"),
    readRows<Job>(client, "sync_jobs", "id,tenant_id,social_account_id,status,started_at,finished_at,lease_until,attempts,max_attempts,next_attempt_at,last_error"),
  ]);
  const missing = jobs.error && (["42P01", "PGRST205"].includes(jobs.error.code) ||
    /schema cache|relation .*does not exist/i.test(jobs.error.message));
  const logs = missing ? await readRows<Job>(client, "sync_logs",
    "id,tenant_id,social_account_id,platform,status,started_at,finished_at,last_error:error_message") : null;
  const result = logs ?? jobs;
  return {
    source: logs ? "sync_logs_fallback" : "sync_jobs",
    summary: result.error ? null : buildSyncQueueSummary(result.rows, accounts.rows, tenants.rows, now),
    alerts: accounts.error ? null : buildTokenReconnectAlerts(accounts.rows, tenants.rows, now),
  };
}
