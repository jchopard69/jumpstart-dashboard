import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSyncQueueSummary, buildTokenReconnectAlerts, fetchAdminSyncHealth } from "../lib/admin-sync-health.ts";

const now = new Date("2026-06-03T12:00:00Z");
const tenants = [{ id: "t", name: "LNH" }];
const account = {
  id: "a", tenant_id: "t", platform: "youtube", account_name: "Chaîne",
  auth_status: "active", token_expires_at: null, last_error: null,
};
const job = {
  id: "j", tenant_id: "t", social_account_id: "a", status: "running" as const,
  started_at: "2026-06-03T11:30:00Z", finished_at: null, last_error: null,
};

test("La file distingue les statuts, reprises et baux strictement expirés", () => {
  const summary = buildSyncQueueSummary([
    { ...job, lease_until: "2026-06-03T11:59:59Z" },
    { ...job, lease_until: now.toISOString() },
    { ...job, status: "queued", attempts: 1, max_attempts: 3, next_attempt_at: now.toISOString() },
    { ...job, status: "queued", attempts: 0 },
    { ...job, status: "failed" }, { ...job, status: "partial" }, { ...job, status: "success" },
  ], [account], tenants, now);
  assert.deepEqual(summary.counts, { pending: 2, running: 2, failed: 1, partial: 1, success: 1 });
  assert.equal(summary.blocked, 1);
  assert.equal(summary.watchJobs.length, 4);
  assert.equal(summary.watchJobs[0].blockedReason, "Bail expiré");
  assert.equal(summary.watchJobs[1].accountName, "Chaîne");
  assert.equal(summary.watchJobs[1].next_attempt_at, now.toISOString());
});

test("Les alertes critiques précèdent les expirations sous sept jours", () => {
  const alerts = buildTokenReconnectAlerts([
    account,
    { ...account, token_expires_at: "2026-06-10T12:00:01Z" },
    { ...account, token_expires_at: "2026-06-10T12:00:00Z" },
    { ...account, auth_status: "expired" },
    { ...account, last_error: "invalid_grant" },
    { ...account, token_expires_at: now.toISOString() },
    { ...account, auth_status: "revoked" },
  ], tenants, now);
  assert.deepEqual(alerts.map(a => a.severity), ["critical", "critical", "critical", "critical", "warning"]);
  assert.equal(alerts[0].actionLabel, "Reconnecter le compte YouTube");
  assert.equal(alerts[0].href, "/admin/clients/t");
});

function mockClient(error: { code: string; message: string }) {
  const tables: Record<string, unknown[]> = {
    tenants, social_accounts: [account],
    sync_logs: [{ ...job, started_at: "2026-06-03T11:29:59Z" }],
  };
  return {
    from(table: string) {
      return {
        select() { return this; },
        order() { return this; },
        range() { return table === "sync_jobs" ? { error } : { data: tables[table], error: null }; },
      };
    },
  } as unknown as Parameters<typeof fetchAdminSyncHealth>[0];
}

test("Une table absente déclenche la lecture des journaux et détecte LNH bloqué", async () => {
  for (const error of [{ code: "42P01", message: "" }, { code: "", message: "sync_jobs absent from schema cache" }]) {
    const health = await fetchAdminSyncHealth(mockClient(error), now);
    assert.equal(health.source, "sync_logs_fallback");
    assert.equal(health.summary?.blocked, 1);
    assert.equal(health.summary?.watchJobs[0].tenantName, "LNH");
  }
});

test("Un refus d’accès laisse la file indisponible", async () => {
  const health = await fetchAdminSyncHealth(mockClient({ code: "42501", message: "permission denied" }), now);
  assert.equal(health.summary, null);
});
