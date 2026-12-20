import { rankPdfPosts } from "./pdf-ranking";
import { resolveSocialImage, pdfImageDataUrl, type ImagePost } from "./social-image";
import { readPostMetric } from "./monthly-review";
import "server-only";

import { getPostEngagements, getPostVisibilityDetails, hasPostEngagementMeasurement } from "@/lib/metrics";
import { PLATFORM_LABELS, type Platform } from "@/lib/types";

type PdfPostSource = ImagePost & {
  caption?: string | null;
  posted_at?: string | null;
  platform?: string | null;
  thumbnail_url?: string | null;
  media_url?: string | null;
  url?: string | null;
  metrics?: unknown;
  media_type?: string | null;
};

export type PdfPostSummary = {
  caption: string;
  date: string;
  platform: string;
  platformLabel: string;
  thumbnailUrl: string | null;
  url: string | null;
  visibility: {
    label: "Impressions" | "Vues" | "Portée" | "Spectateurs uniques";
    value: number;
  };
  engagements: number | null;
  details?: {label:string;value:number}[];
  engagementRate: number | null;
};

function formatPostDate(value?: string | null): string {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export async function buildPdfPostSummaries(
  posts: PdfPostSource[],
  limit: number
): Promise<PdfPostSummary[]> {
  const ranked = rankPdfPosts(posts, limit);
  const selectedPosts = ranked.map(item => item.post);
  // Bound concurrent downloads, not the number of illustrated publications.
  const thumbnails: (string|null)[] = Array(selectedPosts.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({length:Math.min(4,selectedPosts.length)},async()=>{
    while(next<selectedPosts.length) {
      const index=next++;
      const image = await resolveSocialImage(selectedPosts[index]);
      if (image) thumbnails[index] = await pdfImageDataUrl(image);
    }
  }));

  return selectedPosts.map((post, index) => {
    const visibility = ranked[index].visibility;
    const engagements = hasPostEngagementMeasurement(post.metrics as any) ? getPostEngagements(post.metrics as any) : null;
    const platform = String(post.platform ?? "");
    const knownPlatform = platform as Platform;
    const platformLabel =
      platform && knownPlatform in PLATFORM_LABELS
        ? PLATFORM_LABELS[knownPlatform]
        : platform || "Réseau";

    return {
      caption: post.caption ?? "Publication sans titre",
      date: formatPostDate(post.posted_at),
      platform,
      platformLabel,
      thumbnailUrl: thumbnails[index] ?? null,
      url: post.url ?? null,
      visibility,
      engagements,
      details: [...getPostVisibilityDetails(post.metrics as any).filter(item=>item.label!==visibility.label), ...[{label:"J’aime",keys:["likes","like_count"]},{label:"Commentaires",keys:["comments","comments_count","comment_count"]},{label:"Partages",keys:["shares","share_count","reposts"]},{label:"Enregistrements",keys:["saves","saved","save_count"]}].flatMap(item=>{const value=readPostMetric(post.metrics as Record<string,unknown>,item.keys);return value==null?[]:[{label:item.label,value}];})],
      engagementRate: visibility.value > 0 && engagements != null ? (engagements / visibility.value) * 100 : null,
    };
  });
}
