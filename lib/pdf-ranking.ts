import { getPostEngagements, getPostVisibilityDetails } from "./metrics";

export function rankPdfPosts<T extends { metrics?: unknown; posted_at?: string | null }>(posts: T[], limit: number) {
  // Use one metric for the whole network: views first, then the available
  // visibility metric. Never compare views on one post with reach on another.
  const measured = posts.map(post => ({post, details: getPostVisibilityDetails(post.metrics as any)}));
  const metricLabel = (["Vues", "Impressions", "Portée", "Spectateurs uniques"] as const)
    .find(label => measured.some(item => item.details.some(metric => metric.label === label && metric.value > 0)))
    ?? (["Vues", "Impressions", "Portée", "Spectateurs uniques"] as const)
      .find(label => measured.some(item => item.details.some(metric => metric.label === label)));
  if (!metricLabel) return [];
  return measured.flatMap(item => {
    const metric = item.details.find(detail => detail.label === metricLabel);
    return metric ? [{post: item.post, visibility: {label: metricLabel, value: metric.value}}] : [];
  }).sort((a, b) => b.visibility.value - a.visibility.value
    || getPostEngagements(b.post.metrics as any) - getPostEngagements(a.post.metrics as any)
    || String(b.post.posted_at ?? "").localeCompare(String(a.post.posted_at ?? "")))
    .slice(0, limit);
}
