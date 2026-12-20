import Link from "next/link";
import type { StrategyFrame } from "@/lib/strategy-auto-frame";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { ClientStrategySnapshot, StrategyActionItem } from "@/lib/client-strategy";
import { splitStrategyLines } from "@/lib/client-strategy";
import { Target } from "lucide-react";

const STATUS_LABELS: Record<StrategyActionItem["status"], string> = {
  recommended: "Recommandé",
  planned: "Planifié",
  in_progress: "En cours",
  done: "Fait",
  paused: "En pause",
};

const OWNER_LABELS: Record<StrategyActionItem["owner"], string> = {
  jumpstart: "JumpStart",
  client: "Client",
  shared: "Partagé",
};

const PRIORITY_LABELS: Record<StrategyActionItem["priority"], string> = {
  low: "Confort",
  medium: "Important",
  high: "Prioritaire",
  critical: "Critique",
};

function formatMonth(value: string | null | undefined) {
  if (!value) return "Dernier brief";
  return new Date(value).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

function formatDate(value: string | null) {
  if (!value) return null;
  return new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function StrategyBlock({
  title,
  value,
  icon,
}: {
  title: string;
  value: string | null | undefined;
  icon: React.ReactNode;
}) {
  const lines = splitStrategyLines(value);
  if (!lines.length) return null;
  return (
    <Card className="card-surface p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/15 bg-primary/5 text-primary">
          {icon}
        </span>
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      {lines.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {lines.map((line) => (
            <li key={line} className="text-sm leading-relaxed text-muted-foreground">
              {line}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">À formaliser avec l'équipe JumpStart.</p>
      )}
    </Card>
  );
}

export function StrategyOverview({ snapshot, frame, tenantId }: {
  snapshot: ClientStrategySnapshot;
  frame: StrategyFrame;
  tenantId: string;
}) {
  const { scoreSummary: score, recommendedCadence: cadence } = frame;
  const { profile, latestBrief, actionItems } = snapshot;
  const fields = [{title:"Positionnement",value:profile?.positioning},{title:"Cibles prioritaires",value:profile?.target_audience},{title:"Objectifs du trimestre",value:profile?.current_quarter_objectives},{title:"Piliers éditoriaux",value:profile?.editorial_pillars},{title:"Offre à mettre en avant",value:profile?.offer_focus},{title:"Voix de marque",value:profile?.brand_voice},{title:"Note JumpStart",value:profile?.jumpstart_note}];
  return <div className="review-app">
    <header className="review-header">
      <p className="review-eyebrow">Votre stratégie · 30 derniers jours</p>
      <h1>La direction éditoriale</h1>
      <Badge variant="outline">{frame.source === "auto_generated"
        ? "Cadre auto-généré depuis vos données" : "Stratégie personnalisée + données live"}</Badge>
      {frame.mention && cadence.postCount > 0 && <p className="review-small">{frame.mention}.</p>}
    </header>
    <div className="review-panel space-y-7">
    {!cadence.postCount && <div className="review-empty">
      <h2>Aucune publication observée sur les 30 derniers jours</h2>
      <p>Les recommandations apparaîtront dès que des publications seront disponibles.</p>
    </div>}
    {cadence.postCount > 0 && <>
      <section className="review-notice">
        <h2>Score JumpStart v2</h2>
        {score ? <div className="mt-3 grid items-center gap-4 md:grid-cols-3">
          <strong className="text-3xl">{score.score}/100</strong>
          <p>Point fort<br/><strong>{score.strength.label} · {Math.round(score.strength.value)}/100</strong></p>
          <p>Levier prioritaire<br/><strong>{score.primaryLever.label} · {Math.round(score.primaryLever.value)}/100</strong></p>
        </div> : <p>Métriques insuffisantes pour calculer le score.</p>}
      </section>
      <section className="card-surface grid gap-6 p-6 md:grid-cols-2">
        <div><h2>Objectifs prioritaires</h2>
          <ul className="mt-4 list-disc space-y-3 pl-5">{frame.priorityObjectives.map((goal,i) =>
            <li key={i}>{goal}</li>)}</ul>
        </div>
        <div><h2>3 actions concrètes</h2><p className="review-small">Dès la semaine prochaine, par ordre de priorité</p>
          <ol className="mt-4 list-decimal space-y-3 pl-5">{frame.concreteActions.map(action =>
            <li key={action}>{action}</li>)}</ol>
        </div>
      </section>
      <section>
        <h2>Formats &amp; réseaux qui performent (Content DNA)</h2>
        {!frame.winningFormats.length && <p>Aucun format ne se distingue par ses interactions mesurées.</p>}
        <div className="mt-4 grid gap-4 md:grid-cols-2">{frame.winningFormats.map(format =>
          <article className="card-surface space-y-2 p-5" key={format.label}>
            <h3>{format.label}</h3>
            <p>{format.avgEng.toLocaleString("fr-FR", {maximumFractionDigits: 2})} interactions en moyenne sur {format.n} posts</p>
            <Badge variant="outline">{format.reliabilityLabel}</Badge>
            {format.warning && <p className="review-small">{format.warning}</p>}
          </article>)}</div>
      </section>
      <section className="card-surface space-y-3 p-6">
        <h2>Rythme &amp; meilleurs créneaux</h2>
        <p>Sur 30 jours, {cadence.postCount} {cadence.postCount === 1 ? "publication" : "publications"} sur {cadence.activeAccounts} {cadence.activeAccounts === 1 ? "compte actif" : "comptes actifs"}.
          Cible proposée pour les 30 prochains jours <strong>{cadence.target} {cadence.target === 1 ? "publication" : "publications"}</strong>.</p>
        {!cadence.slots.length && <p>Échantillon insuffisant pour recommander un créneau.</p>}
        {cadence.slots.map(slot => <p key={slot.account + slot.window}>
          <strong>{slot.account} · {slot.window}</strong><br/>
          {slot.metric} · {slot.n} posts sur ce créneau parmi {slot.total} analysés.
        </p>)}
      </section>
    </>}
    <Link className="review-small underline" href={{pathname: "/client/intelligence", query: { tenantId }}}>
      Approfondir l’analyse dans JumpStart Intelligence
    </Link>
    {profile?.monthly_focus && <section className="review-notice"><h3>Priorité du mois</h3><p>{profile.monthly_focus}</p></section>}
    {latestBrief && <section className="card-surface p-6"><p className="review-eyebrow">Brief · {formatMonth(latestBrief.period_month)}</p><h2>{latestBrief.title}</h2><p className="mt-4 whitespace-pre-line">{latestBrief.executive_summary}</p><div className="mt-6 grid gap-6 md:grid-cols-3">{[{title:"Résultats à retenir",value:latestBrief.wins},{title:"Enseignements",value:latestBrief.learnings},{title:"Prochain focus",value:latestBrief.next_focus}].filter(f=>f.value).map(f=><div key={f.title}><h3>{f.title}</h3><p className="mt-2 whitespace-pre-line">{f.value}</p></div>)}</div></section>}
    {actionItems.length>0 && <section><h2>Les décisions à suivre</h2><div className="mt-4 divide-y divide-border">{actionItems.map(item=><article key={item.id} className="py-5"><div className="flex flex-wrap gap-2"><Badge variant="outline">{STATUS_LABELS[item.status]}</Badge><span className="review-small">{OWNER_LABELS[item.owner]} · {PRIORITY_LABELS[item.priority]}{item.due_date?` · ${formatDate(item.due_date)}`:''}</span></div><h3 className="mt-3">{item.title}</h3>{item.rationale&&<p className="mt-2">{item.rationale}</p>}{item.expected_impact&&<p className="review-small mt-2">Objectif : {item.expected_impact}</p>}</article>)}</div></section>}
    <section className="grid gap-5 md:grid-cols-2">{fields.map(f=><StrategyBlock key={f.title} title={f.title} value={f.value} icon={<Target className="h-4 w-4"/>}/>)}</section>
  </div></div>;
}
