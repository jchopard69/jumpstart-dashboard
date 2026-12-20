import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionProfile, requireClientAccess, resolveActiveTenantId } from "@/lib/auth";
import { fetchClientStrategySnapshot } from "@/lib/client-strategy";
import { StrategyOverview } from "@/components/strategy/strategy-overview";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchDashboardAccounts, fetchDashboardData } from "@/lib/queries";
import { analyzeAccountBestTimes } from "@/lib/best-time";
import { analyzeContentDna } from "@/lib/content-dna";
import { computeJumpStartScore } from "@/lib/scoring";
import { buildDeterministicStrategyFrame } from "@/lib/strategy-auto-frame";
import { getPostEngagements, hasPostEngagementMeasurement } from "@/lib/metrics";

export const metadata: Metadata = {
  title: "Stratégie JumpStart",
};

export default async function ClientStrategyPage({
  searchParams,
}: {
  searchParams?: { tenantId?: string };
}) {
  const profile = await getSessionProfile();
  if (profile.role === "agency_admin") {
    if (!searchParams?.tenantId && !profile.tenant_id) {
      redirect("/admin");
    }
  } else {
    await requireClientAccess(profile);
  }

  const tenantId = await resolveActiveTenantId(profile, searchParams?.tenantId);
  if (!tenantId) {
    redirect(profile.role === "agency_admin" ? "/admin" : "/client/dashboard");
  }

  const snapshot = await fetchClientStrategySnapshot({
    tenantId,
    admin: profile.role === "agency_admin",
    includeDraftBriefs: profile.role === "agency_admin",
  });

  const scope = {
    tenantId, profile,
    client: profile.role === "agency_admin" ? undefined : createSupabaseServerClient(),
  };
  const accounts = await fetchDashboardAccounts(scope);
  const data = accounts.length ? await fetchDashboardData({
    ...scope, preset: "last_30_days", platforms: Array.from(new Set(accounts.map(a => a.platform))),
  }) : null;
  const posts = (data?.posts ?? []).filter(post => accounts.some(a =>
    a.id === post.social_account_id && a.platform === post.platform));
  const dna = analyzeContentDna({
    posts: posts.filter(post => hasPostEngagementMeasurement(post.metrics)).map(post => ({
      platform: post.platform, media_type: post.media_type, posted_at: post.posted_at,
      metrics: { engagements: getPostEngagements(post.metrics) },
    })),
  });
  const score = data?.metrics.length && posts.length ? computeJumpStartScore({
    ...data.totals, periodDays: 30, postsCount: data.totals.posts_count,
    prevFollowers: data.prevTotals.followers, prevViews: data.prevTotals.views,
    prevReach: data.prevTotals.reach, prevEngagements: data.prevTotals.engagements,
    prevPostsCount: data.prevTotals.posts_count,
  }) : null;
  const frame = buildDeterministicStrategyFrame({
    profile: snapshot.profile, score, dna, postCount: posts.length,
    activeAccounts: new Set(posts.map(post => post.social_account_id)).size,
    bestTimes: analyzeAccountBestTimes(posts, accounts),
  });
  return <StrategyOverview snapshot={snapshot} frame={frame} tenantId={tenantId} />;
}

export const dynamic = "force-dynamic";
