import { countCalendarDays, toIsoDate } from "./date";
import type { Platform } from "./types";
import type { DashboardTotals, PlatformData, SyncStatusInfo } from "./types/dashboard";

type AccountLike = {
  id?: string | null;
  platform?: Platform | string | null;
  last_sync_at?: string | null;
  sync_logs?: SyncStatusInfo[];
  account_name?: string | null;
};

type MetricLike = {
  date?: string | null;
  platform?: Platform | string | null;
  social_account_id?: string | null;
  followers?: number | null;
  views?: number | null;
  reach?: number | null;
  engagements?: number | null;
  posts_count?: number | null;
};

type PlatformDataLike = Pick<PlatformData, "platform"> & {
  totals: DashboardTotals;
  available?: PlatformData["available"];
};

export type PlatformDataQuality = {
  platform: Platform;
  accounts: number;
  coveredDays: number;
  observedAccountDays?: number;
  expectedAccountDays?: number;
  expectedDays: number;
  coverage: number;
  status: "good" | "partial" | "missing";
  missingMetrics: Array<"views" | "reach" | "engagements">;
};

export type AccountQuality = {
  id: string;
  name: string;
  platform: Platform;
  coveredDays: number;
  coverage: number;
  lastSuccessAt: string | null;
  status: SyncStatusInfo["status"];
  freshness: "fresh" | "stale" | "missing";
};

export type DashboardDataQuality = {
  accountQuality?: AccountQuality[];
  overallCoverage: number;
  expectedDays: number;
  staleSync: boolean;
  platformQuality: PlatformDataQuality[];
  actions: string[];
};

function getDaysInclusive(range?: { start: Date; end: Date }): number {
  if (!range) return 0;
  return countCalendarDays(range);
}

function hasMetricSignal(row: MetricLike): boolean {
  // Instagram coverage must represent authoritative account views, not post-count placeholders.
  if(row.platform === "instagram")return row.views != null && Number.isFinite(row.views) && row.views >= 0;
  return [row.followers, row.views, row.reach, row.engagements, row.posts_count]
    .some(value => value != null && Number.isFinite(value) && value >= 0);
}

export function computeDashboardDataQuality(params: {
  range?: { start: Date; end: Date };
  accounts: AccountLike[];
  metrics: MetricLike[];
  perPlatform: PlatformDataLike[];
  lastSync: SyncStatusInfo | null;
}): DashboardDataQuality & { accountQuality: AccountQuality[] } {
  const expectedDays = getDaysInclusive(params.range);
  const platforms = Array.from(
    new Set(
      [
        ...params.accounts.map((account) => account.platform),
        ...params.perPlatform.map((item) => item.platform),
      ].filter(Boolean) as Platform[]
    )
  );

  const accountQuality: AccountQuality[] = [];
  const globalStale = (() => {
    if (params.lastSync?.status !== "success" || !params.lastSync.finished_at) return true;
    const finishedAt = new Date(params.lastSync.finished_at);
    if (Number.isNaN(finishedAt.getTime())) return true;
    return Date.now() - finishedAt.getTime() >= 48 * 60 * 60 * 1000;
  })();

  const platformQuality = platforms.map((platform) => {
    const platformAccounts = params.accounts.filter((account) => account.platform === platform);
    const platformRows = params.metrics.filter((row) => row.platform === platform && row.date &&
      (!params.range || (row.date >= toIsoDate(params.range.start) && row.date <= toIsoDate(params.range.end))));
    // Measure account-days, so one populated account cannot hide a missing account.
    const accountIds = platformAccounts.map(account => account.id).filter(Boolean);
    const coveredFor = (id?: string | null) => new Set(platformRows
      .filter(row => hasMetricSignal(row) && (!id || row.social_account_id === id || (accountIds.length === 1 && !row.social_account_id)))
      .map(row => row.date)).size;
    for (const account of platformAccounts) {
      if (!account.id) continue;
      const latest = account.sync_logs?.[0];
      const lastSuccessAt = latest?.status === "success" ? latest.finished_at : account.last_sync_at ?? null;
      const status = latest?.status ?? (lastSuccessAt ? "success" : "idle");
      const age = Date.now() - Date.parse(lastSuccessAt ?? "");
      const coveredDays = coveredFor(account.id);
      accountQuality.push({
        id: account.id, name: account.account_name || account.id, platform, coveredDays,
        coverage: expectedDays ? Math.min(100, Math.round(100 * coveredDays / expectedDays)) : 0,
        lastSuccessAt, status,
        freshness: !Number.isFinite(age) ? "missing" : age >= 48 * 3600000 ? "stale" : "fresh"
      });
    }
    const observedAccountDays = accountIds.length ? accountIds.reduce((sum, id) => sum + coveredFor(id), 0) : coveredFor();
    const expectedAccountDays = expectedDays * Math.max(1, accountIds.length);
    const coveredDays = new Set(platformRows.filter(hasMetricSignal).map(row => row.date)).size;
    const coverage = expectedAccountDays > 0 ? Math.min(100, Math.round(observedAccountDays / expectedAccountDays * 100)) : 0;
    const summary = params.perPlatform.find((item) => item.platform === platform);
    const missingMetrics: PlatformDataQuality["missingMetrics"] = [];

    if (summary?.available?.views && !platformRows.some(row => row.views != null)) missingMetrics.push("views");
    if (summary?.available?.reach && !platformRows.some(row => row.reach != null)) missingMetrics.push("reach");
    if (summary?.available?.engagements && !platformRows.some(row => row.engagements != null)) missingMetrics.push("engagements");

    const status: PlatformDataQuality["status"] =
      coverage >= 80 && missingMetrics.length === 0
        ? "good"
        : coverage === 0 || missingMetrics.length >= 2
          ? "missing"
          : "partial";

    return {
      platform,
      accounts: platformAccounts.length,
      coveredDays,
      observedAccountDays,
      expectedAccountDays,
      expectedDays,
      coverage,
      status,
      missingMetrics,
    };
  });

  const overallCoverage = platformQuality.length
    ? Math.round(platformQuality.reduce((sum, item) => sum + item.coverage, 0) / platformQuality.length)
    : 0;

  const staleSync = (params.lastSync != null && params.lastSync.status !== "success") || (params.accounts.some(a => "sync_logs" in a || "last_sync_at" in a)
    ? accountQuality.some(a => a.freshness !== "fresh" || a.status !== "success")
    : globalStale);
  const actions: string[] = [];
  if (staleSync) {
    actions.push("Relancer une synchronisation pour rafraîchir les chiffres avant l'analyse client.");
  }
  for (const item of platformQuality) {
    if (item.status === "missing") {
      actions.push(`Vérifier la connexion ${item.platform}: les données exploitables sont absentes ou incomplètes.`);
    } else if (item.status === "partial") {
      actions.push(`Contrôler ${item.platform}: couverture ${item.coverage}% sur la période sélectionnée.`);
    }
  }

  return {
    accountQuality,
    overallCoverage,
    expectedDays,
    staleSync,
    platformQuality,
    actions: actions.slice(0, 4),
  };
}

export type AlertDataQuality = Partial<DashboardDataQuality> & {
  coverage?: number;
  freshness?: AccountQuality["freshness"];
  status?: AccountQuality["status"];
  incomplete?: boolean;
};

export function isCollectionIncomplete(quality?: AlertDataQuality): boolean {
  if (!quality) return false;
  return Boolean(quality.incomplete || quality.staleSync ||
    (quality.overallCoverage ?? 100) < 100 || (quality.coverage ?? 100) < 100 ||
    (quality.status && quality.status !== "success") ||
    (quality.freshness && quality.freshness !== "fresh") ||
    quality.platformQuality?.some(p => p.status !== "good" || p.coverage < 100 ||
      (p.observedAccountDays ?? Infinity) < (p.expectedAccountDays ?? 0)) ||
    quality.accountQuality?.some(a => isCollectionIncomplete(a) || a.coveredDays < (quality.expectedDays ?? 0)));
}
