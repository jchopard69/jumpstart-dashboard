import { describeSample } from "./content-performance";
import { median, normalizeReviewPost, readPostMetric } from "./monthly-review";
import { PLATFORM_LABELS } from "./types";

type PostInput = Parameters<typeof normalizeReviewPost>[0];
export type SocialPost = Omit<PostInput, "id"> & { id?: string } &
  Partial<Record<"likes" | "comments" | "shares" | "saves" | "views" | "impressions" | "engagements", number | null>>;

const labels = {
  question: "Question", stat: "Chiffre & preuve", direct: "Interpellation directe",
  story: "Coulisses & récit", visual_only: "Texte absent ou très court"
};
const lengths = ["Courte < 80 car.", "Moyenne 80 à 220 car.", "Longue > 220 car."];

export function classifyHook(caption?: string | null): keyof typeof labels {
  const text = caption?.trim() ?? "";
  if (Array.from(text).length < 15) return "visual_only";
  const line = text.split(/[\r\n]/, 1)[0].toLowerCase().replace(/^[^\p{L}\d?]+/u, "");
  if (line.includes("?") || /^(pourquoi|comment|quels?|quelles?|qui|quand|où|combien|tu|vous|est-ce)(?!\p{L})/u.test(line)) return "question";
  if (/\d/.test(line)) return "stat";
  if (/\b(tu|vous|ton|ta|tes|votre|vos|toi)\b|^(découvre[z]?|regarde[z]?|clique[z]?|essaie[z]?|essayez|teste[z]?|profite[z]?|partage[z]?|passe[z]?|arrête[z]?|suis|suivez|rejoins|rejoignez|imagine[z]?|savez|faites|fais)\b/u.test(line)) return "direct";
  // Les introductions déclaratives restent dans la famille narrative.
  return "story";
}

function prepare(input: SocialPost) {
  const metrics = input.metrics ?? { ...input };
  const p = normalizeReviewPost({ ...input, id: input.id ?? "", metrics });
  const caption = p.caption.trim();
  const size = Array.from(caption).length;
  const saves = p.saves ?? readPostMetric(metrics, ["favorite_count"]);
  const actions = p.shares == null && saves == null ? null : (p.shares ?? 0) + (saves ?? 0);
  const network = input.platform ? PLATFORM_LABELS[p.platform] ?? input.platform : "Réseau inconnu";
  const format = p.format === "Autre" ? input.media_type || p.format : p.format;
  return {
    format, label: `${format} · ${network}`, actions, shares: p.shares, saves,
    interactions: p.engagements, hook: classifyHook(caption), length: size < 80 ? 0 : size <= 220 ? 1 : 2,
    impressions: readPostMetric(metrics, ["impressions", "impression_count"]),
    views: readPostMetric(metrics, ["views", "view_count", "video_views"]),
    example: { url: p.url, excerpt: Array.from(caption).slice(0, 90).join("") + (size > 90 ? "…" : ""), date: p.date }
  };
}
type Row = ReturnType<typeof prepare>;

function group(rows: Row[], key: "format" | "label") {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const name = row[key];
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(row);
  }
  return Array.from(groups.entries());
}

function rates(rows: Row[], base: "impressions" | "views") {
  function rate(metric: "shares" | "saves") {
    let total = 0, exposure = 0, sampleSize = 0;
    for (const row of rows) {
      const count = row[metric], denominator = row[base];
      if (count == null || !denominator || denominator < 0) continue;
      total += count;
      exposure += denominator;
      sampleSize++;
    }
    return exposure ? { percent: total / exposure * 100, sampleSize } : null;
  }
  return { base, shares: rate("shares"), saves: rate("saves") };
}

export function buildCreativeIntelligence(posts: readonly SocialPost[]) {
  const rows = posts.map(prepare);
  const measured = rows.filter(r => r.interactions != null);
  const baseline = median(measured.map(r => r.interactions!));
  function stats(label: string, subset: Row[]) {
    const value = median(subset.map(r => r.interactions!));
    return { label, example: subset.find(r => r.example.url)?.example ?? null, ...describeSample(subset.length), median: value,
      index: baseline && value != null ? value * 100 / baseline : null };
  }
  const hooks = (Object.keys(labels) as (keyof typeof labels)[]).map(type => {
    const subset = measured.filter(r => r.hook === type);
    return { type, ...stats(labels[type], subset) };
  });
  const bands = lengths.map((label, i) => stats(label, measured.filter(r => r.length === i)));
  const best = Math.max(...bands.map(b => b.median ?? -1));
  const winners = bands.filter(b => b.median === best);
  const winner = winners.length === 1 && bands.filter(b => b.sampleSize).length > 1 ? winners[0] : null;
  const matrix = { reproduce: [] as ReturnType<typeof stats>[], test: [] as ReturnType<typeof stats>[], stop: [] as ReturnType<typeof stats>[] };
  for (const [label, subset] of group(measured, "label")) {
    const item = stats(label, subset);
    const bucket = item.index != null && item.index >= 115 && subset.length >= 3 ? "reproduce"
      : item.index != null && item.index <= 75 && subset.length >= 5 ? "stop" : "test";
    matrix[bucket].push(item);
  }
  const tracked = rows.filter(r => r.actions != null);
  const byFormat = group(tracked, "format").map(([format, subset]) => ({
    format, rates: [rates(subset, "impressions"), rates(subset, "views")]
  }));
  const top = tracked.filter(r => r.actions! > 0).sort((a,b) => b.actions! - a.actions!).slice(0, 3);
  return { sampleSize: measured.length, baseline, hooks, bands, winner, matrix, byFormat, top };
}

export type CreativeIntelligence = ReturnType<typeof buildCreativeIntelligence>;
