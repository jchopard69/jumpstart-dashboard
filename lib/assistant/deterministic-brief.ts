import type { AssistantContext } from "./context";
import type { Evidence } from "./schema";
import type { SubScore } from "../scoring";

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
type Format = { format: string; interactions: { median: number; count: number } };

export function buildDeterministicBrief(context: AssistantContext) {
  const { evidence, period, reference } = context;
  const metrics: string[] = [];
  const formats: string[] = [];
  const alerts: string[] = [];
  const posts: Evidence[] = [];
  const networks: { name: string; percent: number }[] = [];
  let score = "";
  let lever = "";
  let bestFormat = "";
  let measured = false;
  for (const card of evidence) {
    const [kind, scope, key] = card.id.split(":");
    if (kind === "kpi") {
      const { current, percent } = card.facts as { current: number | null; percent: number | null };
      const comparable = percent != null && Number.isFinite(percent);
      if (scope === "global") {
        const value = current != null && Number.isFinite(current) ? number.format(current) : "Non mesuré";
        if (value !== "Non mesuré") measured = true;
        metrics.push(card.title.split(" · ")[0] + " : " + value +
          (comparable ? ` (${percent > 0 ? "+" : ""}${number.format(percent)} %)` : ""));
      } else if (key === "engagements" && comparable) networks.push({ name: scope, percent });
    }
    if (kind === "score") {
      score = "JumpStart Score v2 · " + card.detail;
      const pillars = card.facts as SubScore[];
      if (pillars.length) {
        const strength = pillars.reduce((a,b) => a.score >= b.score ? a : b);
        const priority = pillars.reduce((a,b) => a.weight - a.contribution >= b.weight - b.contribution ? a : b);
        score += " · Point fort : " + strength.label;
        if (priority.weight > priority.contribution) {
          lever = priority.label;
          score += " · Levier prioritaire : " + lever;
        }
      }
    }
    if (kind === "dna") {
      const data = card.facts as { formatsParMedianeDecroissante: Format[] };
      for (const item of data.formatsParMedianeDecroissante.slice(0, 2)) {
        const { count, median } = item.interactions;
        const label = card.title.replace(/^Formats · /, "") + " · " + item.format;
        formats.push(`${label} : ${number.format(median)} interactions médianes (n = ${count})` +
          (count < 5 ? " · Échantillon réduit, tendance à confirmer." : ""));
        bestFormat ||= label;
      }
    }
    if (kind === "quality") {
      const { freshness, status } = card.facts as { freshness: string; status: string };
      if (status !== "success" || freshness !== "fresh") {
        const state = status === "failed" || status === "error" ? "erreur de synchronisation" :
          freshness === "stale" ? "synchronisation en retard" : "synchronisation à vérifier";
        alerts.push(card.title + " · " + state + " · " + card.detail);
      }
    }
    if (kind === "post" && posts.length < 3 && (card.facts as { ranking: string }).ranking === "top interactions") {
      const { id, title, detail, date, url } = card;
      posts.push({ id, title, detail, date, url: url && /^https?:\/\//i.test(url) ? url : undefined });
    }
  }
  const leader = networks.sort((a,b) => b.percent - a.percent)[0];
  const network = leader ? `Meilleure évolution des interactions mesurées : ${leader.name} (${number.format(leader.percent)} %). Les chiffres seuls ne permettent pas d’en établir la cause.` :
    "Aucune évolution comparable des interactions par réseau.";
  const recommendations = [
    bestFormat ? `Tester une nouvelle accroche pour ${bestFormat} et comparer les interactions à la médiane indiquée.` :
      "Renseigner les formats et relever les interactions de chaque publication pour comparer les médianes.",
    posts.length ? `Reprendre le sujet du contenu en tête (${posts[0].detail}) et varier uniquement l’appel à l’action.` :
      "Vérifier la remontée des publications et de leurs interactions dans les comptes connectés.",
    alerts.length ? "Relancer la synchronisation des comptes signalés puis vérifier la couverture." :
      lever ? `Suivre le pilier « ${lever} » sur la prochaine période de même durée et comparer sa note.` :
      "Contrôler la couverture de la période précédente avant de comparer les résultats."
  ];
  const summary = measured ? "Bilan du " + period.join(" au ") : "Aucun indicateur consolidé disponible sur cette période.";
  const overview = measured ? metrics.join("\n") + (metrics.some(m => m.includes("%")) ? "\nRéférence du " + reference.join(" au ") : "") : "";
  const dna = formats.length ? "Content DNA\n" + formats.join("\n") : "Content DNA · Données insuffisantes pour comparer les formats.";
  const top = posts.length ? "Top publications par interactions" : "Aucune publication avec interactions mesurées.";
  return { summary, overview, score, dna, network, top, recommendations, limitations: alerts, evidence: posts, evidenceIds: posts.map(p => p.id) };
}

export type DeterministicBrief = ReturnType<typeof buildDeterministicBrief>;

export function answerDeterministically(question: string, context: AssistantContext | DeterministicBrief) {
  const brief = "period" in context ? buildDeterministicBrief(context) : context;
  const { overview, score, dna, network, top, ...result } = brief;
  const sections = /réseau|progress/i.test(question) ? [network, overview] :
    /format|dna/i.test(question) ? [dna] :
    /publication|contenu/i.test(question) ? [top, dna, "Le classement ne suffit pas à expliquer les écarts."] :
    [overview, score, dna, top];
  return { ...result, answer: sections.filter(Boolean).join("\n\n") };
}
