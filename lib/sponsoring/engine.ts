import type { SocialPost } from "../creative-intelligence";
import { readPostMetric } from "../monthly-review";

export type Sponsor = {
  id: string;
  name: string;
  aliases: string[];
  hashtags: string[];
  target_posts: number | null;
  target_impressions: number | null;
  cpm_eur: number;
  is_active: boolean;
};

type Terms = Pick<Sponsor, "name" | "aliases" | "hashtags">;
type Post = SocialPost & { reach?: number | null };

export function normalizeText(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();
}

function matcher(sponsor: Terms) {
  const terms = new Map<string, { term: string; pattern: RegExp }>();
  for (const term of [sponsor.name, ...sponsor.aliases, ...sponsor.hashtags]) {
    const key = normalizeText(term).replace(/^[@#]/, "");
    if ((key.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 2 || terms.has(key)) continue;
    const literal = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    terms.set(key, { term, pattern: new RegExp("(?<![\\p{L}\\p{N}_])" + literal + "(?![\\p{L}\\p{N}_])", "u") });
  }
  return (caption: string) => {
    const matchedTerms = Array.from(terms.values()).filter(t => t.pattern.test(caption)).map(t => t.term);
    return { matched: matchedTerms.length > 0, matchedTerms };
  };
}

export function matchSponsorInPost(sponsor: Terms, post: Pick<Post, "caption">) {
  return matcher(sponsor)(normalizeText(post.caption ?? ""));
}

function measure(post: Post) {
  const metrics = { ...post, ...post.metrics };
  const impressions = readPostMetric(metrics, ["impressions", "impression_count", "views", "view_count", "video_views", "reach"]);
  const engagements = readPostMetric(metrics, ["engagements"]) ??
    [["likes","like_count"], ["comments","comment_count","comments_count"], ["shares","share_count"], ["saves","save_count","saved","favorite_count"]]
      .reduce((sum, keys) => sum + (readPostMetric(metrics, keys) ?? 0), 0);
  return {
    id: post.id, platform: post.platform ?? "Autre", date: post.posted_at ?? null,
    url: post.url && /^https?:\/\//i.test(post.url) ? post.url : null,
    excerpt: (post.caption ?? "").slice(0, 180), impressions, engagements
  };
}

function progress(value: number, target: number | null) {
  return target && target > 0 ? Math.round(value * 10000 / target) / 100 : null;
}

export function buildSponsoringReport(sponsors: Sponsor[], posts: Post[], options: { evidenceLimit?: number } = {}) {
  const unique = new Map(posts.map((post, index) => [post.id ?? index, post]));
  const prepared = Array.from(unique.values(), post => ({
    caption: normalizeText(post.caption ?? ""), evidence: measure(post)
  }));
  const detected = new Set<ReturnType<typeof measure>>();
  const rows = sponsors.filter(s => s.is_active).map(sponsor => {
    const match = matcher(sponsor);
    const matches = prepared.filter(p => match(p.caption).matched).map(p => p.evidence);
    const networks = new Map<string, { postsCount: number; impressions: number; engagements: number }>();
    let impressions = 0;
    let engagements = 0;
    for (const post of matches) {
      detected.add(post);
      const network = networks.get(post.platform) ?? { postsCount: 0, impressions: 0, engagements: 0 };
      network.postsCount++;
      network.impressions += post.impressions ?? 0;
      network.engagements += post.engagements;
      networks.set(post.platform, network);
      impressions += post.impressions ?? 0;
      engagements += post.engagements;
    }
    const postsCount = matches.length;
    const emvEur = Math.round(impressions * Math.round(sponsor.cpm_eur * 100) / 1000) / 100;
    return {
      sponsor, postsCount, impressions, engagements, emvEur,
      postsProgressPct: progress(postsCount, sponsor.target_posts),
      impressionsProgressPct: progress(impressions, sponsor.target_impressions),
      byPlatform: Object.fromEntries(networks),
      evidencePosts: matches.sort((a,b) => (b.impressions ?? 0) - (a.impressions ?? 0))
        .slice(0, options.evidenceLimit ?? 5)
    };
  });
  return { sponsors: rows, totals: {
    sponsorsCount: rows.length, postsCount: detected.size,
    impressions: rows.reduce((sum, row) => sum + row.impressions, 0),
    emvEur: Math.round(rows.reduce((sum, row) => sum + row.emvEur, 0) * 100) / 100
  }};
}
