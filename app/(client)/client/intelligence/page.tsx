import { Simulator } from "@/components/ideas/simulator";
import { normalizeReviewPost } from "@/lib/monthly-review";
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
  if (access.status !== 200) return <p>Ce client est indisponible.</p>;
  if (access.profile.role === "agency_admin" && searchParams?.tenantId !== access.tenantId) {
    const query = new URLSearchParams({ ...searchParams, tenantId: access.tenantId });
    redirect("/client/intelligence?" + query);
  }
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
  const observations = (dashboard?.posts??[]).map(post=>{
    const p=normalizeReviewPost(post)
    const value=(label:string)=>p.visibilityDetails?.find(v=>v.label===label)?.value??null
    return {account:p.accountId,id:p.id,format:post.media_type==='multi_image'?'Carrousel':p.format,date:p.date,url:p.url,
      values:{Interactions:p.engagements,Vues:value('Vues'),Impressions:value('Impressions')}}
  })
  return <main className="mx-auto max-w-6xl space-y-6 [overflow-wrap:anywhere]">
    <header className="review-header">
      <p className="review-eyebrow">JumpStart Studio / {name}</p>
      <h1>Intelligence</h1>
      <p className="mt-2 text-slate-600">Ce qui a marché, pourquoi, et quoi faire cette semaine</p>

    </header>
    <details className="rounded-2xl border border-slate-200/80 bg-white p-4 text-sm shadow-sm">
      <summary className="cursor-pointer font-medium">Filtres · {selected.platform === "all" ? "Tous les réseaux" : selected.platform} · {filtered.length === 1 ? filtered[0].account_name : filtered.length + " comptes"}</summary>
    <form className="mt-4 flex flex-wrap items-end gap-3">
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
    </form></details>

    {filtered.length>0&&<Simulator key={JSON.stringify(scope)} tenant={tenantId} posts={observations}
      accounts={filtered.map(a=>({id:a.id,name:a.account_name+' · '+a.platform}))}
      now={Date.now()} period={toIsoDate(range.start)+' au '+toIsoDate(range.end)}/>}
    {deterministicBrief ? <>
      <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">{deterministicBrief.summary}</h2>
        {deterministicBrief.score && <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 p-4 text-slate-900">
          {deterministicBrief.score.split(" · ").map((part,i) =>
            <span key={part} className={i === 1 ? "text-3xl font-semibold text-teal-800" : "text-sm font-medium"}>{part}</span>)}
        </div>}
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {deterministicBrief.indicators.map(({ label, value, change }) => <div key={label} className="rounded-xl bg-muted p-3">
            <dt className="text-sm">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums sm:text-xl">{value}</dd>
            <dd className={change.startsWith("+") ? "text-sm text-emerald-700" : change.startsWith("-") ? "text-sm text-rose-700" : "text-sm text-slate-500"}>{change}</dd>
          </div>)}
        </dl>
        {deterministicBrief.referenceLabel && <p className="text-xs text-muted-foreground">{deterministicBrief.referenceLabel}</p>}
        <h3 className="font-semibold">Trois priorités cette semaine</h3>
        <ol className="grid gap-4 md:grid-cols-3">
          {deterministicBrief.recommendations.map((text,i) => <li key={i} className="rounded-2xl border border-slate-200/80 bg-white p-4 text-sm leading-6 shadow-sm">
            <strong>{i+1}. </strong>{text}
            {deterministicBrief.links[i] && <a className="mt-2 block underline" href={deterministicBrief.links[i]} target="_blank" rel="noopener noreferrer">Voir la publication ↗</a>}
          </li>)}
        </ol>
      </section>
      {creativeIntelligence && <CreativeIntelligencePanel data={creativeIntelligence} />}
      <AssistantChat deterministicBrief={deterministicBrief} aiConfigured={aiConfigured} key={JSON.stringify(scope)} scope={scope} />
    </> : <p>Aucun compte connecté pour cette sélection.</p>}
    <nav className="grid gap-3 sm:grid-cols-2">
      <a className="rounded-xl border p-4 hover:bg-muted" href={`/client/strategy?tenantId=${tenantId}`}>
        <strong>Stratégie ↗</strong>
        <p className="text-sm">Objectifs, cadence et meilleurs créneaux.</p>
      </a>
      <a className="rounded-xl border p-4 hover:bg-muted" href={`/client/sponsoring?tenantId=${tenantId}`}>
        <strong>Sponsoring ↗</strong>
        <p className="text-sm">Suivi des sponsors, impressions et valorisation média.</p>
      </a>
    </nav>
  </main>;
}

export const dynamic = "force-dynamic";
