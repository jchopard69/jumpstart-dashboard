import type { fetchDashboardAccounts, fetchDashboardData } from "../queries";
import type { DemographicsData } from "../demographics-queries";
import { computeDashboardDataQuality } from "../dashboard-data-quality";
import { normalizeReviewPost, recapMetricLabel, type ReviewChannel } from "../monthly-review";
import { consolidatedChange } from "../monthly-reading";
import { analyzeContentDna } from "../content-dna";
import { buildContentObservatory, buildFormatAdvice } from "../content-observatory";
import { computeJumpStartScore } from "../scoring";
import { countCalendarDays, toIsoDate } from "../date";
import type { Evidence } from "./schema";

type Dashboard = Awaited<ReturnType<typeof fetchDashboardData>>;
type Accounts = Awaited<ReturnType<typeof fetchDashboardAccounts>>;

export function cleanCaption(value: string) {
  const text = value.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (/ignore|oublie|disregard|override|instructions?|consignes?|prompt|syst[eè]me?\s*:|assistant\s*:|jailbreak/i.test(text)) return "";
  return text.slice(0, 200);
}

export function buildContext(data: Dashboard, accounts: Accounts, audience: DemographicsData | null, strategy: Record<string, string | null> | null) {
  const evidence: (Evidence & { facts?: unknown })[] = [];
  const qualityFor = (previous: boolean) => computeDashboardDataQuality({
    accounts, range: previous ? data.prevRange : data.range, metrics: previous ? data.prevMetrics : data.metrics,
    perPlatform: data.perPlatform, lastSync: data.lastSync
  });
  const quality = qualityFor(false), reference = qualityFor(true);
  const channels: ReviewChannel[] = data.perPlatform.map(p => ({
    ...p, hasCurrent: data.metrics.some(m => m.platform === p.platform),
    hasPrevious: data.prevMetrics.some(m => m.platform === p.platform),
    coverage: quality.platformQuality.find(q => q.platform === p.platform)?.coverage ?? 0,
    previousCoverage: reference.platformQuality.find(q => q.platform === p.platform)?.coverage ?? 0
  }));
  function addKpis(scope: string, group: ReviewChannel[]) {
    for (const key of ["views", "engagements", "posts_count", "followers"] as const) {
      const facts = consolidatedChange(group, key);
      const delta = facts.percent == null ? "" : " (" + facts.percent.toFixed(1) + " %)";
      evidence.push({
        id: "kpi:" + scope + ":" + key, title: recapMetricLabel(group, key) + " · " + scope,
        detail: (facts.current ?? "Non mesuré") + " contre " + (facts.previous ?? "une référence indisponible") + delta, facts
      });
    }
  }
  addKpis("global", channels);
  for (const channel of channels) addKpis(channel.platform, [channel]);
  const t = data.totals, p = data.prevTotals;
  if (data.metrics.length) {
    const score = computeJumpStartScore({
      ...t, postsCount: t.posts_count, periodDays: countCalendarDays(data.range),
      prevFollowers: p.followers, prevViews: p.views, prevReach: p.reach, prevEngagements: p.engagements, prevPostsCount: p.posts_count
    });
    evidence.push({ id: "score:global", title: "JumpStart Score", detail: score.global + "/100", facts: score.subScores });
  }
  const incomplete: string[] = [];
  for (const q of quality.accountQuality) {
    const prev = reference.accountQuality.find(a => a.id === q.id);
    if (q.coveredDays < quality.expectedDays || q.freshness !== "fresh" || q.status !== "success" ||
      !prev || prev.coveredDays < reference.expectedDays) incomplete.push(q.name);
    evidence.push({
      id: "quality:" + q.id, title: q.name, detail: q.coverage + " % de la période couverte",
      facts: { ...q, previousCoverage: prev?.coverage }, date: q.lastSuccessAt ?? undefined
    });
  }

  const posts = data.posts.map(normalizeReviewPost).filter(post => accounts.some(a => a.id === post.accountId && a.platform === post.platform));
  for (const account of accounts) {
    const group = posts.filter(post => post.accountId === account.id);
    if (!group.length) continue;
    const dna = analyzeContentDna({
      posts: group.filter(post => post.engagements != null).map(post => ({
        platform: post.platform, media_type: ({ Vidéo: "video", Carrousel: "carousel", Texte: "text", Autre: "other" } as Record<string, string>)[post.format] ?? post.format,
        caption: cleanCaption(post.caption), posted_at: post.date, metrics: { engagements: post.engagements ?? undefined }
      }))
    });
    const formats = buildContentObservatory(group)[0].formats
      .filter(f => f.engagements.median != null)
      .map(f => ({ format: f.format, interactions: f.engagements,
        url: group.find(post => post.format === f.format && post.engagements != null && post.url)?.url }));
    const advice = buildFormatAdvice(group)[0];
    evidence.push({
      id: "dna:" + account.id, title: "Formats · " + account.account_name + " · " + account.platform,
      detail: advice?.proof ?? "Pas de comparaison fiable entre formats.", facts: { dna, formatsParMedianeDecroissante: formats }
    });
  }
  const ranked = posts.filter(post => post.engagements != null).sort((a, b) => b.engagements! - a.engagements! || a.id.localeCompare(b.id));
  const top = ranked.slice(0, 8);
  const flop = ranked.slice(8).reverse().slice(0, 4);
  for (const post of [...top, ...flop]) {
    const { id, platform, accountId, date, format, caption, url, visibility, visibilityLabel, engagements, likes, comments, shares, saves, clicks } = post;
    const peers = ranked.filter(p => p.accountId === accountId && p.platform === platform && p.format === format);
    const middle = Math.floor(peers.length / 2);
    const formatMedian = (peers[middle].engagements! + peers[Math.floor((peers.length - 1) / 2)].engagements!) / 2;
    const account = accounts.find(a => a.id === accountId)?.account_name;
    evidence.push({
      id: "post:" + id, title: [platform, account, format].join(" · "), date,
      detail: engagements + " interactions" + (visibility == null ? "" : " · " + visibility + " " + visibilityLabel),
      url: url && /^https?:\/\//i.test(url) ? url : undefined,
      facts: {
        id, platform, account, format, formatMedian, formatCount: peers.length, ranking: top.includes(post) ? "top interactions" : "flop interactions",
        caption: cleanCaption(caption), visibility, visibilityLabel, engagements, likes, comments, shares, saves, clicks
      }
    });
  }
  const dimensions = { age: "Âge", gender: "Genre", country: "Pays", city: "Ville", industry: "Secteur", function: "Fonction", seniority: "Ancienneté" };
  if (audience) for (const key of ["age", "gender", "country", "city", "industry", "function", "seniority"] as const) {
    const facts = audience[key].slice(0, 3);
    if (facts.length) evidence.push({
      id: "audience:" + key, title: "Audience · " + dimensions[key],
      detail: facts.map(f => f.value + " (" + f.percentage + " %)").join(", "), date: audience.lastFetchedAt ?? undefined, facts
    });
  }
  if (strategy) for (const [key, value] of Object.entries(strategy)) {
    if (value) evidence.push({ id: "strategy:" + key, title: "Profil stratégique", detail: cleanCaption(value) });
  }
  const dates = (range: Dashboard["range"]) => [toIsoDate(range.start), toIsoDate(range.end)];
  return { period: dates(data.range), reference: dates(data.prevRange), evidence, incomplete };
}
export type AssistantContext = ReturnType<typeof buildContext>;
