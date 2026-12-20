import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUserTenants } from "@/lib/auth";
import { fetchClientStrategySnapshot } from "@/lib/client-strategy";
import { StrategyOverview } from "@/components/strategy/strategy-overview";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchDashboardAccounts, fetchDashboardData } from "@/lib/queries";
import { analyzeAccountBestTimes } from "@/lib/best-time";
import { analyzeContentDna } from "@/lib/content-dna";
import { authorize } from "@/lib/assistant/access";
import { cookies } from "next/headers";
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
  const client = createSupabaseServerClient();
  const access = await authorize(client, searchParams?.tenantId, getUserTenants, cookies().get("active_tenant_id")?.value);
  if (access.status !== 200) return <p>Ce client est indisponible.</p>;
  if (access.profile.role === "agency_admin" && searchParams?.tenantId !== access.tenantId) {
    const query = new URLSearchParams({ ...searchParams, tenantId: access.tenantId });
    redirect("/client/strategy?" + query);
  }
  const { tenantId, profile, name } = access;
  const snapshot = await fetchClientStrategySnapshot({
    tenantId,
    admin: profile.role === "agency_admin",
    includeDraftBriefs: profile.role === "agency_admin",
  });

  const scope = {
    tenantId, profile,
    client,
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
  const frame = buildDeterministicStrategyFrame({
    profile: snapshot.profile, dna, networks: accounts.map(a => a.platform),
    bestTimes: analyzeAccountBestTimes(posts, accounts),
  });
  return <StrategyOverview name={name} admin={profile.role === "agency_admin"} snapshot={snapshot} frame={frame} tenantId={tenantId} />;
}

export const dynamic = "force-dynamic";
