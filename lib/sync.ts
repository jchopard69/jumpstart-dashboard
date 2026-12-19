import { hasDailyGaps } from "./daily-series";
import { computeDashboardDataQuality, isCollectionIncomplete } from "./dashboard-data-quality";
import { emptyResult, upsertPosts } from "./sync-account";
import { errorMessage } from "./sync-errors";
import type { SyncAttempt, SyncJob } from "./sync-jobs";
import {instagramDates} from "@/lib/social-platforms/meta/account-insights";
import { retainedPostExtras } from "@/lib/post-metric-extras";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { mergeMetaPostMetrics } from "./social-platforms/meta/post-insights";
import { coerceMetric } from "@/lib/metrics";
import { decryptToken } from "@/lib/crypto";
import { getConnector } from "@/lib/connectors";
import { getValidAccessToken } from "@/lib/social-platforms/core/token-manager";
import { normalizeLinkedInFollowerSeries } from "@/lib/social-platforms/linkedin/community";
import { computeJumpStartScore } from "@/lib/scoring";
import { saveScoreSnapshot } from "@/lib/score-history";
import { isDemoTenant, logDemoAccess } from "@/lib/demo";
import { syncDemographics } from "@/lib/demographics-sync";
import { createTenantNotification } from "@/lib/notifications";
import { buildMetricDropAlert, buildScoreDropAlert } from "@/lib/alerting";
import type { Platform } from "@/lib/types";

const ACCOUNT_SYNC_CONCURRENCY_LIMIT = 2;
const TENANT_SYNC_CONCURRENCY_LIMIT = 3;

async function runWithLimit<T>(
  items: T[],
  concurrencyLimit: number,
  handler: (item: T) => Promise<void>
) {
  const queue = [...items];
  const workers = new Array(Math.max(1, concurrencyLimit)).fill(null).map(async () => {
    while (queue.length) {
      const item = queue.shift();
      if (!item) return;
      await handler(item);
    }
  });
  await Promise.all(workers);
}

export async function runTenantSync(tenantId: string, platform?: Platform) {
  const supabase = createSupabaseServiceClient();
  if (await isDemoTenant(tenantId, supabase)) {
    logDemoAccess("sync_skipped", { tenantId, platform: platform ?? "all" });
    return;
  }

  const { data: accounts, error } = await supabase
    .from("social_accounts")
    .select("id,tenant_id,platform,external_account_id,token_encrypted,refresh_token_encrypted")
    .eq("tenant_id", tenantId)
    .eq("auth_status", "active")
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  const filtered = platform ? accounts.filter((acc) => acc.platform === platform) : accounts;
  if (!filtered.length) {
    return;
  }

  let syncSucceeded = false;

  await runWithLimit(filtered, ACCOUNT_SYNC_CONCURRENCY_LIMIT, async (account) => {
    const counts = emptyResult();
    await syncAccount(supabase, tenantId, account, counts);
    if (counts.status !== "failed") syncSucceeded = true;
  });
  if (syncSucceeded) await afterSync(tenantId, supabase);
}

type Service = ReturnType<typeof createSupabaseServiceClient>;
type Account = {
  id: string;
  platform: Platform;
  external_account_id: string;
  token_encrypted: string | null;
  refresh_token_encrypted: string | null;
};

export async function runAccountSync(job: SyncJob, signal: AbortSignal, counts: SyncAttempt) {
  const db = createSupabaseServiceClient();
  const { data, error } = await db.from("social_accounts")
    .select("id,platform,external_account_id,token_encrypted,refresh_token_encrypted,tenants!inner(is_active,is_demo)")
    .eq("tenant_id", job.tenant_id).eq("id", job.social_account_id).eq("auth_status", "active")
    .eq("tenants.is_active", true).eq("tenants.is_demo", false).single();
  if (error || !data) throw error ?? new Error("Compte indisponible");
  await syncAccount(db, job.tenant_id, data, counts, signal);
}

async function syncAccount(supabase: Service, tenantId: string, account: Account, counts: SyncAttempt, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await supabase
    .from("sync_logs")
    .update({ status: "failed", finished_at: new Date().toISOString(), error_message: "Sync timed out (stale)" })
    .eq("tenant_id", tenantId)
    .eq("social_account_id", account.id)
    .eq("status", "running")
    .lt("started_at", new Date(Date.now() - 30 * 60 * 1000).toISOString());

  signal?.throwIfAborted();
  const { data: log, error: logError } = await supabase
    .from("sync_logs")
    .insert({
      tenant_id: tenantId,
      platform: account.platform,
      social_account_id: account.id,
      status: "running",
      started_at: new Date().toISOString()
    })
    .select()
    .single();
  if (logError || !log?.id) {
    throw new Error(`Failed to create sync log: ${logError?.message ?? "missing log id"}`);
  }

  counts.logId = log.id;
  try {
    signal?.throwIfAborted();
    const connector = getConnector(account.platform);
    const secret = process.env.ENCRYPTION_SECRET;
    if ((account.token_encrypted || account.refresh_token_encrypted) && !secret) {
      throw new Error("ENCRYPTION_SECRET is not configured");
    }
    const accessToken = account.token_encrypted
      ? await getValidAccessToken(account.id)
      : null;
    const refreshToken = account.refresh_token_encrypted
      ? decryptToken(account.refresh_token_encrypted, secret!)
      : null;

    // Rotate insight reads across busy accounts instead of starving older posts.
    const postInsightsCheckedAt: Record<string, number> = {};
    if (account.platform === 'facebook' || account.platform === 'instagram') {
      const { data: history, error: historyError } = await supabase.from('social_posts')
        .select('external_post_id,metrics').eq('tenant_id', tenantId)
        .eq('social_account_id', account.id).eq('platform', account.platform)
        .gte('posted_at', new Date(Date.now() - 90 * 86400000).toISOString())
        .order('posted_at', { ascending: false }).limit(1000);
      if (historyError) throw new Error(`Post insight history unavailable: ${historyError.message}`);
      for (const row of history ?? []) postInsightsCheckedAt[row.external_post_id] = Number((row.metrics as Record<string, unknown>)?._visibility_checked_at) || 0;
    }
    const existingIG = new Map<string,Record<string,unknown>>();
    if(account.platform==='instagram') {
      const {data:history,error}=await supabase.from('social_daily_metrics')
        .select('date,followers,impressions,reach,engagements,likes,comments,shares,saves,views,watch_time,posts_count,raw_json')
        .eq('tenant_id',tenantId).eq('social_account_id',account.id)
        .gte('date',new Date(Date.now()-90*86400000).toISOString().slice(0,10));
      if(error)throw new Error('Historique Instagram indisponible');
      for(const row of history??[])existingIG.set(row.date,row);
    }
    const result = await connector.sync({
      tenantId,
      socialAccountId: account.id,
      externalAccountId: account.external_account_id,
      accessToken,
      refreshToken,
      postInsightsCheckedAt,
      instagramInsightDates:account.platform==='instagram'?instagramDates(Date.now(),Object.fromEntries([...existingIG].map(([day,row])=>[day,Number((row.raw_json as Record<string,unknown>)?._ig_daily_views_version)||0]))):undefined,
    });

    signal?.throwIfAborted();
    if (account.platform === "linkedin" && result.dailyMetrics.length) {
      const sorted = [...result.dailyMetrics].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
      const earliest = sorted[0]?.date;
      let baseline = 0;
      if (earliest) {
        const { data: baselineRow } = await supabase
          .from("social_daily_metrics")
          .select("followers,date")
          .eq("tenant_id", tenantId)
          .eq("platform", account.platform)
          .eq("social_account_id", account.id)
          .lt("date", earliest)
          .order("date", { ascending: false })
          .limit(1)
          .maybeSingle();
        baseline = baselineRow?.followers ?? 0;
      }
      const normalized = normalizeLinkedInFollowerSeries(sorted, baseline);
      console.log(
        `[sync] LinkedIn follower series normalized: tenant=${tenantId}, account=${account.id}, baseline=${baseline}, first=${normalized[0]?.followers ?? 0}, final=${normalized[normalized.length - 1]?.followers ?? 0}`
      );
      result.dailyMetrics = normalized;

      const linkedinContentKeys = ["impressions", "reach", "engagements", "views", "likes", "comments", "shares"] as const;
      type LinkedInContentSnapshot = {
        date?: string | null;
        impressions?: number | null;
        reach?: number | null;
        engagements?: number | null;
        views?: number | null;
        likes?: number | null;
        comments?: number | null;
        shares?: number | null;
      };
      const hasContentSignals = normalized.some((metric) =>
        linkedinContentKeys.some((key) => coerceMetric(metric[key]) > 0)
      );

      // When DMA analytics is throttled (429), connector can return valid posts but
      // all content metrics as 0. Keep previous values instead of wiping history.
      if (!hasContentSignals && result.posts.length > 0) {
        const startDate = normalized[0]?.date;
        const endDate = normalized[normalized.length - 1]?.date;
        if (startDate && endDate) {
          const { data: existingRows, error: existingRowsError } = await supabase
            .from("social_daily_metrics")
            .select("date,impressions,reach,engagements,views,likes,comments,shares")
            .eq("tenant_id", tenantId)
            .eq("platform", account.platform)
            .eq("social_account_id", account.id)
            .gte("date", startDate)
            .lte("date", endDate);

          if (existingRowsError) {
            console.warn(`[sync] Failed to load existing LinkedIn daily metrics fallback: ${existingRowsError.message}`);
          } else {
            const existingByDate = new Map(
              (existingRows ?? []).map((row) => [String(row.date ?? ""), row as LinkedInContentSnapshot])
            );
            let restoredDays = 0;

            for (const metric of normalized) {
              const dateKey = String(metric.date ?? "");
              const existing = existingByDate.get(dateKey);
              if (!existing) continue;

              const incomingHasAny = linkedinContentKeys.some((key) => coerceMetric(metric[key]) > 0);
              if (incomingHasAny) continue;

              const existingHasAny = linkedinContentKeys.some((key) => coerceMetric(existing[key]) > 0);
              if (!existingHasAny) continue;

              for (const key of linkedinContentKeys) {
                metric[key] = coerceMetric(existing[key]);
              }
              restoredDays++;
            }

            if (restoredDays > 0) {
              console.warn(`[sync] LinkedIn analytics fallback applied: restored content metrics on ${restoredDays} day(s)`);
            }
          }
        }
      }
    }

    if (result.dailyMetrics.length) {
      const metricsPayload = result.dailyMetrics.map((metric) => {
        if(account.platform==='instagram') {
          const old=existingIG.get(metric.date)??{};
          return {tenant_id:tenantId,platform:account.platform,social_account_id:account.id,date:metric.date,
            ...Object.fromEntries(['followers','impressions','reach','engagements','likes','comments','shares','saves','views','watch_time','posts_count'].map(key=>[key,(metric as unknown as Record<string,unknown>)[key]??old[key]??null])),
            raw_json:metric.raw_json};
        }
        return ({
        tenant_id: tenantId,
        platform: account.platform,
        social_account_id: account.id,
        date: metric.date,
        followers: coerceMetric(metric.followers),
        impressions: coerceMetric(metric.impressions),
        reach: coerceMetric(metric.reach),
        engagements: coerceMetric(metric.engagements),
        likes: coerceMetric(metric.likes),
        comments: coerceMetric(metric.comments),
        shares: coerceMetric(metric.shares),
        saves: coerceMetric(metric.saves),
        views: coerceMetric(metric.views),
        watch_time: coerceMetric(metric.watch_time),
        posts_count: coerceMetric(metric.posts_count),
        raw_json: null
      });});
      signal?.throwIfAborted();
      const { error: metricsError } = await supabase.from("social_daily_metrics").upsert(metricsPayload, {
        onConflict: "tenant_id,platform,social_account_id,date"
      });
      if (metricsError) {
        throw new Error(`Failed to upsert metrics: ${metricsError.message}`);
      }
      counts.rows_upserted = metricsPayload.length;
    }

    if (result.posts.length) {
      const externalPostIds = Array.from(
        new Set(
          result.posts
            .map((post) => String(post.external_post_id || ""))
            .filter((id) => id.length > 0)
        )
      );
      const existingMetricsByExternalId = new Map<string, Record<string, unknown>>();
      const existingMediaByExternalId = new Map<string, {thumbnail_url?: string; media_url?: string}>();
      for (let batchStart = 0; batchStart < externalPostIds.length; batchStart += 100) {
        const { data: existingPosts, error: existingPostsError } = await supabase
          .from("social_posts")
          .select("external_post_id,metrics,thumbnail_url,media_url")
          .eq("tenant_id", tenantId)
          .eq("platform", account.platform)
          .eq("social_account_id", account.id)
          .in("external_post_id", externalPostIds.slice(batchStart, batchStart + 100));
        if (existingPostsError) {
          throw new Error(`Existing post data unavailable for ${account.platform}`);
        } else {
          for (const existingPost of existingPosts ?? []) {
            existingMediaByExternalId.set(String(existingPost.external_post_id), existingPost);
            existingMetricsByExternalId.set(
              String(existingPost.external_post_id ?? ""),
              (existingPost.metrics as Record<string, unknown> | null) ?? {}
            );
          }
        }
      }

      const payloads = [];
      for (const post of result.posts) {
        try {
          const externalPostId = String(post.external_post_id ?? "");
          if (!externalPostId) throw new Error("Identifiant de publication absent");
          const incomingMetrics = (post.metrics as Record<string, unknown> | null) ?? {};
          const existingMetrics = existingMetricsByExternalId.get(externalPostId) ?? {};
          const incomingHasAnyMetric = Object.values(incomingMetrics).some((value) => coerceMetric(value) > 0);
          const readMetric = (key: string) => {
            if (Object.prototype.hasOwnProperty.call(incomingMetrics, key)) {
              const incoming = coerceMetric(incomingMetrics[key]);
              if (
                account.platform === "linkedin" &&
                incoming === 0 &&
                !incomingHasAnyMetric
              ) {
                const existing = coerceMetric(existingMetrics[key]);
                if (existing > 0) return existing;
              }
              return incoming;
            }
            return coerceMetric(existingMetrics[key]);
          };

          const likes = readMetric("likes");
          const comments = readMetric("comments");
          const shares = readMetric("shares");
          const saves = readMetric("saves");
          const views = readMetric("views");
          const plays = readMetric("plays");
          const videoViews = readMetric("video_views");
          const mediaViews = readMetric("media_views");
          const engagements = readMetric("engagements");
          const impressions = readMetric("impressions");
          const reach = readMetric("reach");

          const postPayload = {
            tenant_id: tenantId,
            platform: account.platform,
            social_account_id: account.id,
            external_post_id: externalPostId,
            posted_at: post.posted_at || new Date().toISOString(),
            url: post.url ? String(post.url).slice(0, 500) : null,
            caption: post.caption ? String(post.caption).replace(/\u0000/g, '').slice(0, 500) : null,
            media_type: post.media_type ? String(post.media_type).slice(0, 50) : null,
            thumbnail_url: post.thumbnail_url ? String(post.thumbnail_url) : existingMediaByExternalId.get(externalPostId)?.thumbnail_url ?? null,
            media_url: post.media_url ? String(post.media_url) : existingMediaByExternalId.get(externalPostId)?.media_url ?? null,
            metrics: account.platform === 'instagram' || account.platform === 'facebook'
              ? mergeMetaPostMetrics(account.platform, incomingMetrics, existingMetrics)
              : {
              likes,
              comments,
              shares,
              saves,
              views,
              plays,
              video_views: videoViews,
              media_views: mediaViews,
              engagements,
              impressions,
              reach,
              ...retainedPostExtras(account.platform, incomingMetrics, existingMetrics)
            },
            raw_json: null
          };

          payloads.push(postPayload);
        } catch (error) {
          counts.posts_failed++;
          counts.last_error = errorMessage(error);
        }
      }
      await upsertPosts(payloads, batch => supabase.from("social_posts").upsert(batch, {
        onConflict: "tenant_id,platform,social_account_id,external_post_id"
      }), counts, signal);
      if (counts.status === "failed") throw new Error(counts.last_error ?? "Échec des publications");
    }

    signal?.throwIfAborted();
    const { error: accountUpdateError } = await supabase
      .from("social_accounts")
      .update({
        auth_status: "active",
        ...(counts.status === "success" && { last_sync_at: new Date().toISOString() }),
        last_error: counts.last_error
      })
      .eq("id", account.id);
    if (accountUpdateError) {
      throw new Error(`Failed to update social account: ${accountUpdateError.message}`);
    }

    signal?.throwIfAborted();
    const { error: logUpdateError } = await supabase
      .from("sync_logs")
      .update({
        status: counts.status,
        error_message: counts.last_error,
        finished_at: new Date().toISOString(),
        rows_upserted: counts.rows_upserted + counts.posts_upserted
      })
      .eq("id", log.id);
    if (logUpdateError) {
      throw new Error(`Failed to update sync log: ${logUpdateError.message}`);
    }
  } catch (syncError) {
    if (signal?.aborted) {
      await supabase.from("sync_logs").update({
        status: "failed", error_message: errorMessage(signal.reason), finished_at: new Date().toISOString()
      }).eq("id", log.id).eq("status", "running");
      return;
    }
    const syncErrorMessage = errorMessage(syncError);
    counts.status = "failed";
    counts.last_error = syncErrorMessage;
    const { error: accountFailError } = await supabase
      .from("social_accounts")
      .update({
        last_error: syncErrorMessage.slice(0, 2000)
      })
      .eq("id", account.id);
    if (accountFailError) {
      console.error("[sync] Failed to update social account error:", accountFailError.message);
    }

    const { error: logFailError } = await supabase
      .from("sync_logs")
      .update({
        status: "failed",
        finished_at: new Date().toISOString(),
        error_message: syncErrorMessage,
        rows_upserted: counts.rows_upserted + counts.posts_upserted
      })
      .eq("id", log.id);
    if (logFailError) {
      console.error("[sync] Failed to update sync log:", logFailError.message);
    }

    if (!logFailError) delete counts.logId;
    await createTenantNotification({
      tenantId,
      type: "sync_failure",
      title: `Synchronisation échouée (${account.platform})`,
      message: syncErrorMessage.slice(0, 400),
      metadata: {
        platform: account.platform,
        social_account_id: account.id,
        external_account_id: account.external_account_id,
      },
      dedupeWindowMinutes: 360,
    });
  }
}

export async function afterSync(tenantId: string, supabase: Service, accountIds?: string[]) {
  // Calculer le score une seule fois par client et par lot.
  {
    try {
      const periodDays = 30;
      const end = new Date();
      const start = new Date(end);
      start.setUTCHours(0, 0, 0, 0);
      start.setUTCDate(start.getUTCDate() - periodDays + 1);
      const prevStart = new Date(start);
      prevStart.setUTCDate(prevStart.getUTCDate() - periodDays);

      const [{ data: currentMetrics }, { data: prevMetrics }, currentPostsResult, prevPostsResult, accountsResult] = await Promise.all([
        supabase.from("social_daily_metrics")
          .select("followers,impressions,reach,engagements,views,posts_count,social_account_id,date")
          .eq("tenant_id", tenantId)
          .gte("date", start.toISOString().slice(0, 10))
          .lte("date", end.toISOString().slice(0, 10)),
        supabase.from("social_daily_metrics")
          .select("followers,impressions,reach,engagements,views,posts_count,social_account_id,date")
          .eq("tenant_id", tenantId)
          .gte("date", prevStart.toISOString().slice(0, 10))
          .lt("date", start.toISOString().slice(0, 10)),
        supabase.from("social_posts")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .gte("posted_at", start.toISOString())
          .lte("posted_at", end.toISOString()),
        supabase.from("social_posts")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .gte("posted_at", prevStart.toISOString())
          .lt("posted_at", start.toISOString()),
        supabase.from("social_accounts")
          .select("id,platform,last_sync_at,sync_logs(status,finished_at,started_at)")
          .eq("tenant_id", tenantId)
          .order("started_at", { referencedTable: "sync_logs", ascending: false })
          .limit(1, { referencedTable: "sync_logs" }),
      ]);

      const accounts = accountsResult.data ?? [];
      const rows = [...(prevMetrics ?? []), ...(currentMetrics ?? [])];
      const platforms = new Map(accounts.map(a => [a.id, a.platform]));
      // Les dates des lignes sont en UTC, le calcul de couverture utilise le calendrier local.
      const calendarDay = (date: Date) => new Date(date.toISOString().slice(0, 10) + "T12:00:00");
      const dataQuality = {
        ...computeDashboardDataQuality({
          accounts, range: { start: calendarDay(prevStart), end: calendarDay(end) }, perPlatform: [], lastSync: null,
          metrics: rows.map(row => ({ ...row, platform: platforms.get(row.social_account_id) })),
        }),
        incomplete: currentPostsResult.count == null || prevPostsResult.count == null ||
          accounts.some(account => hasDailyGaps(rows.filter(row => row.social_account_id === account.id), periodDays * 2)),
      };

      const sumMetrics = (rows: typeof currentMetrics) => {
        if (!rows?.length) return { followers: 0, views: 0, reach: 0, engagements: 0 };

        // Followers are "latest snapshot" per social account (not summed across days).
        // Keep the row with the greatest date for each account.
        const latestFollowers = new Map<string, { date: string; followers: number }>();

        let views = 0, reach = 0, engagements = 0;
        for (const r of rows) {
          views += coerceMetric(r.views);
          reach += coerceMetric(r.reach);
          engagements += coerceMetric(r.engagements);

          const accountId = r.social_account_id ? String(r.social_account_id) : "";
          const date = r.date ? String(r.date) : "";
          if (!accountId || !date) continue;

          const followers = coerceMetric(r.followers);
          const existing = latestFollowers.get(accountId);
          if (!existing || date > existing.date) {
            latestFollowers.set(accountId, { date, followers });
          }
        }

        let followers = 0;
        for (const entry of latestFollowers.values()) followers += entry.followers;
        return { followers, views, reach, engagements };
      };

      const current = sumMetrics(currentMetrics);
      const prev = sumMetrics(prevMetrics);
      const today = new Date().toISOString().slice(0, 10);
      const { data: previousScoreSnapshot } = await supabase
        .from("score_snapshots")
        .select("global_score,grade,snapshot_date,sub_scores,period_days")
        .eq("tenant_id", tenantId)
        .lt("snapshot_date", today)
        .order("snapshot_date", { ascending: false })
        .limit(1)
        .maybeSingle();

      const score = computeJumpStartScore({
        followers: current.followers,
        views: current.views,
        reach: current.reach,
        engagements: current.engagements,
        postsCount: currentPostsResult.count ?? 0,
        prevFollowers: prev.followers,
        prevViews: prev.views,
        prevReach: prev.reach,
        prevEngagements: prev.engagements,
        prevPostsCount: prevPostsResult.count ?? 0,
        periodDays,
      });

      const metricDropAlert = buildMetricDropAlert({
        dataQuality,
        current: {
          postsCount: currentPostsResult.count ?? undefined,
          followers: current.followers,
          views: current.views,
          reach: current.reach,
          engagements: current.engagements,
        },
        previous: {
          postsCount: prevPostsResult.count ?? undefined,
          followers: prev.followers,
          views: prev.views,
          reach: prev.reach,
          engagements: prev.engagements,
        },
      });

      const scoreDropAlert = buildScoreDropAlert({
        dataQuality,
        currentScore: score.global,
        previousScore: previousScoreSnapshot?.sub_scores?.[0]?.version === score.version &&
          previousScoreSnapshot?.period_days === periodDays ? previousScoreSnapshot.global_score : null,
        currentGrade: score.grade,
        previousGrade: previousScoreSnapshot?.grade ?? null,
      });

      if (!isCollectionIncomplete(dataQuality)) await saveScoreSnapshot(tenantId, score, periodDays);

      if (metricDropAlert) {
        await createTenantNotification({
          tenantId,
          type: metricDropAlert.metadata.type === "data_quality" ? "info" : "metric_drop",
          title: metricDropAlert.title,
          message: metricDropAlert.message,
          metadata: metricDropAlert.metadata,
          dedupeWindowMinutes: 24 * 60,
        });
      }

      if (scoreDropAlert) {
        await createTenantNotification({
          tenantId,
          type: "score_drop",
          title: scoreDropAlert.title,
          message: scoreDropAlert.message,
          metadata: scoreDropAlert.metadata,
          dedupeWindowMinutes: 24 * 60,
        });
      }
    } catch (scoreError) {
      console.warn("[sync] Failed to compute/save score snapshot:", scoreError);
    }
  }

  // Limiter la collecte démographique aux comptes traités.
  {
    try {
      await syncDemographics(tenantId, accountIds);
      console.log(`[sync] Demographics synced for ${tenantId}`);
    } catch (demoError) {
      console.warn("[sync] Failed to sync demographics:", demoError);
    }
  }

}

type GlobalSyncTarget = {
  tenantId: string;
  lastSyncAt: string | null;
};

async function listGlobalSyncTargets() {
  const supabase = createSupabaseServiceClient();
  const [{ data: tenants, error: tenantsError }, { data: accounts, error: accountsError }] = await Promise.all([
    supabase
      .from("tenants")
      .select("id")
      .eq("is_active", true)
      .eq("is_demo", false),
    supabase
      .from("social_accounts")
      .select("tenant_id,last_sync_at")
      .eq("auth_status", "active"),
  ]);

  if (tenantsError) {
    throw new Error(tenantsError.message);
  }

  if (accountsError) {
    throw new Error(accountsError.message);
  }

  const activeTenantIds = new Set((tenants ?? []).map((tenant) => tenant.id));
  const lastSyncByTenant = new Map<string, string | null>();

  for (const account of accounts ?? []) {
    const tenantId = String(account.tenant_id ?? "");
    if (!tenantId || !activeTenantIds.has(tenantId)) continue;

    const lastSyncAt =
      typeof account.last_sync_at === "string" && account.last_sync_at.length > 0
        ? account.last_sync_at
        : null;
    const existing = lastSyncByTenant.get(tenantId);

    if (!existing || !lastSyncAt || lastSyncAt < existing) {
      lastSyncByTenant.set(tenantId, lastSyncAt);
    }
  }

  return Array.from(lastSyncByTenant.entries())
    .map(([tenantId, lastSyncAt]) => ({ tenantId, lastSyncAt }))
    .sort((a, b) => {
      if (!a.lastSyncAt && !b.lastSyncAt) return a.tenantId.localeCompare(b.tenantId);
      if (!a.lastSyncAt) return -1;
      if (!b.lastSyncAt) return 1;
      return a.lastSyncAt.localeCompare(b.lastSyncAt);
    });
}

export async function runGlobalSync() {
  const targets = await listGlobalSyncTargets();

  const summary = {
    totalTenants: targets.length,
    succeeded: 0,
    failed: 0,
    failures: [] as Array<{ tenantId: string; error: string }>,
  };

  await runWithLimit(targets, TENANT_SYNC_CONCURRENCY_LIMIT, async (target) => {
    try {
      await runTenantSync(target.tenantId);
      summary.succeeded += 1;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      summary.failed += 1;
      summary.failures.push({
        tenantId: target.tenantId,
        error: errorMessage,
      });
      console.error("[sync] Global sync tenant failed", {
        tenantId: target.tenantId,
        error: errorMessage,
      });
    }
  });

  console.log("[sync] Global sync summary", summary);

  if (summary.failed === summary.totalTenants && summary.totalTenants > 0) {
    throw new Error("Global sync failed for every tenant");
  }

  return summary;
}
