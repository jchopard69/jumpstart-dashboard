"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { buildSponsoringReport } from "@/lib/sponsoring/engine";

const number = (value: number) => value.toLocaleString("fr-FR");
const euro = (value: number) => value.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const fields = [
  ["name", "Nom du partenaire", "Daikin"],
  ["aliases", "Alias et mentions", "@daikin, Daikin France"],
  ["hashtags", "Hashtags", "#DaikinStarligue"],
  ["target_posts", "Publications promises", "Facultatif"],
  ["target_impressions", "Objectif d’impressions", "Facultatif"],
  ["cpm_eur", "CPM (€)", "12"]
];

function Goal({ label, value, target, pct }: {
  label: string; value: number; target: number | null; pct: number | null
}) {
  return <div>
    <div className="flex flex-wrap justify-between gap-1">
      <span>{label}</span>
      <strong>{number(value)}{pct !== null && target && <> / {number(target)} · {number(pct)} %</>}</strong>
    </div>
    {pct !== null && <progress aria-label={label} className="mt-2 h-2 w-full accent-teal-600" max={100} value={Math.min(100,pct)} />}
  </div>;
}

export function SponsoringWorkspace({ tenantId, days, report }: {
  tenantId: string; days: number; report: ReturnType<typeof buildSponsoringReport>
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { totals } = report;

  async function save(method: "POST" | "DELETE", body: object, form?: HTMLFormElement) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/client/sponsoring/sponsors?tenantId=" + tenantId, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      if (!response.ok) {
        setError((await response.json()).error || "Modification impossible.");
        return;
      }
      form?.reset();
      router.refresh();
    } catch {
      setError("Impossible de joindre le serveur. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const list = (key: string) => String(data.get(key)).split(",").map(s => s.trim()).filter(Boolean);
    const goal = (key: string) => data.get(key) ? Number(data.get(key)) : null;
    void save("POST", {
      name: data.get("name"), aliases: list("aliases"), hashtags: list("hashtags"),
      target_posts: goal("target_posts"), target_impressions: goal("target_impressions"),
      cpm_eur: Number(data.get("cpm_eur"))
    }, event.currentTarget);
  }

  return <div className="space-y-6 text-sm text-slate-700">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="section-label">Module 02 · Partenariats</p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Sponsoring</h1>
      </div>
      <nav aria-label="Période" className="flex rounded-xl border bg-white p-1">
        {[30,90].map(n => <Link key={n} href={"?tenantId=" + tenantId + "&days=" + n}
          aria-current={days === n ? "page" : undefined}
          className={days === n ? "rounded-lg bg-slate-900 px-3 py-2 text-white" : "px-3 py-2"}>
          {n} derniers jours
        </Link>)}
      </nav>
    </header>
    <section className="rounded-2xl bg-slate-950 p-6 text-white">
      <dl className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries({
          "Sponsors suivis": number(totals.sponsorsCount), "Posts uniques détectés": number(totals.postsCount),
          "Impressions partenaires": number(totals.impressions), "EMV indicative": euro(totals.emvEur)
        }).map(([label,value]) => <div key={label}>
          <dt className="text-slate-300">{label}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
        </div>)}
      </dl>
      <p className="mt-5 border-t border-white/20 pt-4 text-xs leading-5 text-slate-300">
        EMV = impressions ÷ 1 000 × CPM de chaque partenaire. Chaque publication compte une fois par partenaire.
        À défaut d’impressions, le calcul utilise les vues puis la portée mesurées. Les mesures absentes sont exclues de la valorisation.
      </p>
    </section>
    <aside className="rounded-xl border-l-4 border-teal-600 bg-teal-50 p-4 leading-6 text-teal-950">
      <strong>Détection actuelle</strong> · Noms, mentions et hashtags dans les légendes des publications synchronisées.
      La détection des logos par IA sur les photos et vidéos viendra enrichir ce même tableau.
    </aside>
    {error && <p role="alert" className="sticky top-16 z-10 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    <details className={panel} open={!totals.sponsorsCount}>
      <summary className="cursor-pointer font-semibold text-slate-900">Ajouter un partenaire</summary>
      <form onSubmit={add} className="mt-5 grid gap-4 md:grid-cols-3">
        {fields.map(([key,label,placeholder],i) => <label key={key}>{label}
          <input name={key} type={i < 3 ? "text" : "number"} required={i === 0 || i === 5}
            defaultValue={i === 5 ? 12 : undefined} step={i === 5 ? 0.01 : 1} min={0}
            className="mt-1 block w-full rounded-lg border p-2.5" placeholder={placeholder} />
        </label>)}
        <p className="self-center text-xs md:col-span-2">Séparez les alias et les hashtags par des virgules.</p>
        <Button type="submit" disabled={busy}>Ajouter le partenaire</Button>
      </form>
    </details>
    {!totals.sponsorsCount && <p>Ajoutez votre premier partenaire pour analyser les publications de la période.</p>}
    {report.sponsors.map(row => {
      const s = row.sponsor;
      return <article className={panel + " space-y-5 break-words"} key={s.id}>
        <header className="flex flex-wrap justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-slate-950">{s.name}</h2>
            <p className="mt-1 text-teal-800">{[...s.aliases, ...s.hashtags.map(t => t.startsWith("#") ? t : "#" + t)].join(" · ")}</p>
          </div>
          <div><p>EMV indicative</p><strong className="text-xl text-teal-800">{euro(row.emvEur)}</strong></div>
        </header>
        <div className="grid gap-5 rounded-xl bg-slate-50 p-4 md:grid-cols-2">
          <Goal label="Posts livrés" value={row.postsCount} target={s.target_posts} pct={row.postsProgressPct} />
          <Goal label="Impressions" value={row.impressions} target={s.target_impressions} pct={row.impressionsProgressPct} />
        </div>
        <p>Valorisation indicative basée sur un CPM paramétrable de {number(s.cpm_eur)} €/1 000 impressions, hors visibilité logo vidéo.</p>
        <ul className="flex flex-wrap gap-2">
          {Object.entries(row.byPlatform).map(([name,item]) => <li key={name} className="rounded-lg border px-3 py-2 text-xs">
            <strong className="capitalize">{name}</strong> · {item.postsCount} posts · {number(item.impressions)} impressions · {number(item.engagements)} interactions
          </li>)}
        </ul>
        <h3 className="font-semibold">Publications preuves · {number(row.engagements)} interactions sur la période</h3>
        {!row.postsCount && <p>Aucune mention détectée sur cette période.</p>}
        <ol className="divide-y">
          {row.evidencePosts.map(p => <li key={p.id} className="py-3">
            <div className="mb-1 text-xs text-slate-600">
              {p.date && new Date(p.date).toLocaleDateString("fr-FR", { timeZone:"Europe/Paris" })} · {p.platform} · {p.impressions === null ? "Impressions indisponibles" : number(p.impressions) + " impressions"} · {number(p.engagements)} interactions
            </div>
            {p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-800 underline underline-offset-4">{p.excerpt} ↗</a> : p.excerpt}
          </li>)}
        </ol>
        <button type="button" className="text-xs text-red-700 hover:underline" disabled={busy}
          onClick={() => { if (window.confirm("Supprimer définitivement le partenaire " + s.name + " et ses expositions ?")) void save("DELETE", {id:s.id}); }}>
          Supprimer le partenaire
        </button>
      </article>;
    })}
  </div>;
}
