import { redirect } from "next/navigation";
import { sponsoringAccess } from "@/lib/sponsoring/access";
import { buildSponsoringReport, type Sponsor } from "@/lib/sponsoring/engine";
import { SponsoringWorkspace } from "@/components/sponsoring/sponsoring-workspace";
import type { SocialPost } from "@/lib/creative-intelligence";

export default async function SponsoringPage({ searchParams }: {
  searchParams: { days?: string; tenantId?: string }
}) {
  const access = await sponsoringAccess(searchParams.tenantId);
  if (access.status !== 200) return <p>Ce client est indisponible.</p>;
  if (access.profile.role === "agency_admin" && searchParams?.tenantId !== access.tenantId) {
    const query = new URLSearchParams({ ...searchParams, tenantId: access.tenantId });
    redirect("/client/sponsoring?" + query);
  }
  const { client, tenantId } = access;
  const days = searchParams.days === "90" ? 90 : 30;
  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  const sponsors: Sponsor[] = [];
  const posts: SocialPost[] = [];
  const size = 500;
  for (;;) {
    const { data, error } = await client.from("sponsors")
      .select("id,name,aliases,hashtags,target_posts,target_impressions,cpm_eur,is_active")
      .eq("tenant_id", tenantId).eq("is_active", true).order("name").order("id")
      .range(sponsors.length, sponsors.length + size - 1);
    if (error) return <section className="rounded-xl bg-white p-6">
      <h1 className="text-xl font-semibold">Sponsoring</h1>
      {["42P01", "PGRST205"].includes(error.code)
        ? "Le suivi des partenaires est temporairement indisponible."
        : "Chargement des partenaires impossible. Réessayez ultérieurement."}
    </section>;
    sponsors.push(...data);
    if (data.length < size) break;
  }
  while (sponsors.length) {
    const { data, error } = await client.from("social_posts")
      .select("id,platform,caption,posted_at,url,metrics")
      .eq("tenant_id", tenantId).gte("posted_at", start.toISOString()).lte("posted_at", end.toISOString())
      .order("posted_at", { ascending: false }).order("id").range(posts.length, posts.length + size - 1);
    if (error) return <p>Chargement des publications impossible. Réessayez ultérieurement.</p>;
    posts.push(...data);
    if (data.length < size) break;
  }
  return <SponsoringWorkspace key={tenantId} tenantId={tenantId} days={days}
    report={buildSponsoringReport(sponsors, posts)} />;
}

export const dynamic = "force-dynamic";
