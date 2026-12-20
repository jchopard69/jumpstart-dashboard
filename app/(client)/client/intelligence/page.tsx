import { buildCreativeIntelligence } from "@/lib/creative-intelligence";
import { CreativeIntelligencePanel } from "@/components/intelligence/creative-intelligence-panel";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getUserTenants } from "@/lib/auth";
import { authorize } from "@/lib/assistant/access";
import { filters, requestSchema } from "@/lib/assistant/schema";
import { buildContext } from "@/lib/assistant/context";
import { selectProvider } from "@/lib/assistant/provider";
import { buildDeterministicBrief } from "@/lib/assistant/deterministic-brief";
import { fetchDashboardData, fetchDashboardAccounts } from "@/lib/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveDateRange, toIsoDate } from "@/lib/date";
import { AssistantChat } from "@/components/assistant/assistant-chat";

export const metadata = { title: "JumpStart Intelligence" };

export default async function IntelligencePage({ searchParams }: { searchParams: Record<string, string> }) {
  const client = createSupabaseServerClient();
  const access = await authorize(client, searchParams.tenantId, getUserTenants, cookies().get("active_tenant_id")?.value);
  if (access.status !== 200) redirect(access.status === 401 ? "/login" : "/client/dashboard");
  const { tenantId, profile, name } = access;
  const accounts = await fetchDashboardAccounts({ profile, tenantId, client });
  const parsed = filters.safeParse(searchParams);
  const selected = parsed.data;
  if (!selected || !requestSchema.safeParse({ ...selected, tenantId, question: "Bilan" }).success)
    return <p>La période ou le compte sélectionné est invalide.</p>;
  const range = resolveDateRange(selected.preset, selected.from, selected.to);
  const scope = { ...selected, tenantId };
  const filtered = accounts.filter(a => (selected.platform === "all" || a.platform === selected.platform) &&
    (selected.accountId === "all" || a.id === selected.accountId));
  const aiConfigured = process.env.AI_ASSISTANT_ENABLED === "true" && selectProvider() !== null;
  const dashboard = filtered.length ? await fetchDashboardData({
    ...scope, client, profile, socialAccountId: selected.accountId,
    platforms: Array.from(new Set(filtered.map(a => a.platform)))
  }) : null;
  const deterministicBrief = dashboard && buildDeterministicBrief(buildContext(dashboard, filtered, null, null));
  const creativeIntelligence = dashboard && buildCreativeIntelligence(dashboard.posts);
  return <main className="mx-auto max-w-3xl space-y-6 py-6">
    <header className="review-header">
      <p className="review-eyebrow">JumpStart Studio / {name}</p>
      <h1>JumpStart Intelligence</h1>
      <p>Explorez vos résultats et préparez vos prochains contenus.</p>
    </header>
    <form className="flex flex-wrap items-end gap-3 text-sm">
      <input type="hidden" name="tenantId" value={tenantId} />
      <input type="hidden" name="preset" value="custom" />
      {(["from", "to"] as const).map(key => <label key={key}>{key === "from" ? "Du" : "Au"}
        <input required className="block rounded-xl border bg-background p-2" name={key} type="date"
          defaultValue={toIsoDate(key === "from" ? range.start : range.end)} /></label>)}
      <label>Réseau
        <select name="platform" defaultValue={selected.platform} className="block rounded-xl border bg-background p-2">
          <option value="all">Tous les réseaux</option>
          {Array.from(new Set(accounts.map(a => a.platform))).map(platform => <option key={platform} value={platform}>{platform}</option>)}
        </select>
      </label>
      <label>Compte
        <select name="accountId" defaultValue={selected.accountId} className="block max-w-56 rounded-xl border bg-background p-2">
          <option value="all">Tous les comptes</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.account_name} · {a.platform}</option>)}
        </select>
      </label>
      <button className="rounded-xl border p-2">Appliquer</button>
    </form>

    {deterministicBrief ? <AssistantChat deterministicBrief={deterministicBrief} aiConfigured={aiConfigured} key={JSON.stringify(scope)} scope={scope} /> : <p>Aucun compte connecté pour cette sélection.</p>}
    {creativeIntelligence && <CreativeIntelligencePanel data={creativeIntelligence} />}
  </main>;
}
