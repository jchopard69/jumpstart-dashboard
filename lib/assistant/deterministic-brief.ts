import type { AssistantContext } from "./context";
import type { Evidence } from "./schema";
import type { SubScore } from "../scoring";

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
type Format = { url?: string | null; format: string; interactions: { median: number; count: number } };

export function buildDeterministicBrief(context: AssistantContext) {
  const { evidence, period, reference } = context;
  const metrics: string[] = [];
  const formats: string[] = [];
  const alerts: string[] = [];
  const posts: Evidence[] = [];
  const networks: { name: string; percent: number }[] = [];
  let score = "";
  let lever = "";
  const candidates: { text: string; median: number; url?: string }[] = [];
  const checks: string[] = [];
  const indicators: { label: string; value: string; change: string }[] = [];
  let measured = false;
  for (const card of evidence) {
    const [kind, scope, key] = card.id.split(":");
    if (kind === "kpi") {
      const { current, percent } = card.facts as { current: number | null; percent: number | null };
      const comparable = percent != null && Number.isFinite(percent);
      if (scope === "global") {
        const value = current != null && Number.isFinite(current) ? number.format(current) : "Non mesuré";
        if (value !== "Non mesuré") measured = true;
        indicators.push({ label: card.title.split(" · ")[0], value,
          change: comparable ? `${percent > 0 ? "+" : ""}${number.format(percent)} %` : "Sans comparaison" });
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
        score += " · Point fort : " + strength.label.replace("Momentum", "Dynamique");
        if (priority.weight > priority.contribution) {
          lever = priority.label.replace("Momentum", "Dynamique");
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
        if (item === data.formatsParMedianeDecroissante[0]) {
          const other = data.formatsParMedianeDecroissante[1];
          const comparison = other ? `, contre ${number.format(other.interactions.median)} en ${other.format} (${other.interactions.count} posts)` : "";
          candidates.push({ median, url: item.url && /^https?:\/\//i.test(item.url) ? item.url : undefined,
            text: `Tester une nouvelle accroche sur ${label}. Médiane de ${number.format(median)} interactions sur ${count} posts${comparison}.${count < 5 ? " À confirmer." : ""}` });
        }
      }
    }
    if (kind === "quality") {
      checks.push(card.title + " · " + card.detail);
      const { freshness, status, coverage, previousCoverage } = card.facts as { coverage: number; previousCoverage?: number; freshness: string; status: string };
      if (status !== "success" || freshness !== "fresh" || coverage < 100 || (previousCoverage ?? 0) < 100) {
        const state = status === "failed" || status === "error" ? "erreur de synchronisation" :
          freshness === "stale" ? "synchronisation en retard" : freshness !== "fresh" || status !== "success" ? "mise à jour à vérifier" :
          "relevés incomplets, période précédente : " + (previousCoverage == null ? "non mesurée" : previousCoverage + " %");
        alerts.push(card.title + " · " + state + " · " + card.detail);
      }
    }
    if (kind === "post" && posts.length < 3 && (card.facts as { ranking: string }).ranking === "top interactions") {
      const { id, title, detail, date, url } = card;
      const { formatMedian, formatCount } = card.facts as { formatMedian?: number; formatCount?: number };
      const comparison = formatMedian != null && formatCount && formatCount > 1
        ? ` · Médiane du format : ${number.format(formatMedian)} interactions (${formatCount} posts${formatCount < 5 ? ", à confirmer" : ""})` : "";
      posts.push({ id, title, detail: detail + comparison, date, url: url && /^https?:\/\//i.test(url) ? url : undefined });
    }
  }
  const leader = networks.sort((a,b) => b.percent - a.percent)[0];
  const network = leader ? `Meilleure évolution des interactions mesurées : ${leader.name} (${number.format(leader.percent)} %). Les chiffres seuls ne permettent pas d’en établir la cause.` :
    "Aucune évolution comparable des interactions par réseau.";
  const best = candidates.sort((a,b) => b.median - a.median)[0];
  const recommendations = [
    best ? best.text :
      "Renseigner les formats et relever les interactions de chaque publication pour comparer les médianes.",
    posts.length ? `Reprendre le sujet du contenu en tête sur ${posts[0].title} (${posts[0].detail}) et varier uniquement l’appel à l’action.` :
      "Vérifier la remontée des publications et de leurs interactions dans les comptes connectés.",
    alerts.length ? `Vérifier les jours manquants et la dernière mise à jour de ${alerts[0]}.` :
      lever ? `Suivre le pilier « ${lever} » sur la prochaine période de même durée et comparer sa note.` :
      "Contrôler la couverture de la période précédente avant de comparer les résultats."
  ];
  const frenchDates = (dates: string[]) => dates.map(date => date.split("-").reverse().join("/")).join(" au ");
  const summary = measured ? "Bilan du " + frenchDates(period) : "Aucun indicateur consolidé disponible sur cette période.";
  const overview = measured ? metrics.join("\n") + (metrics.some(m => m.includes("%")) ? "\nRéférence du " + frenchDates(reference) : "") : "";
  const dna = formats.length ? "Content DNA\n" + formats.join("\n") : "Content DNA · Données insuffisantes pour comparer les formats.";
  const top = posts.length ? "Top publications par interactions" : "Aucune publication avec interactions mesurées.";
  return { referenceLabel: metrics.some(m => m.includes("%")) ? "Référence du " + frenchDates(reference) : "", indicators, checks, links: [best?.url, posts[0]?.url], summary, overview, score, dna, network, top, recommendations, limitations: alerts, evidence: posts, evidenceIds: posts.map(p => p.id) };
}

export type DeterministicBrief = ReturnType<typeof buildDeterministicBrief>;

export function answerDeterministically(question: string, context: AssistantContext | DeterministicBrief) {
  const brief = "period" in context ? buildDeterministicBrief(context) : context;
  const { overview, score, dna, network, top, checks, indicators, links, referenceLabel, ...result } = brief;
  const [shoot, adapt] = result.recommendations;
  const ranking = [top, ...result.evidence.map(p => [p.title, p.date?.slice(0, 10), p.detail].filter(Boolean).join(" · "))].join("\n");
  const formats = dna.replace("Content DNA", "Formats par compte");
  const respond = (sections: string[], recommendations: string[], evidence = result.evidence) => ({
    ...result, recommendations, evidence, evidenceIds: evidence.map(p => p.id),
    answer: sections.filter(Boolean).join("\n\n")
  });
  if (/vérifi|verifi|fiabil|manqu|couverture|synchron/i.test(question)) {
    const audit = result.limitations.length ? result.limitations : checks;
    return { ...respond([checks.length ? `${result.limitations.length} ${result.limitations.length > 1 ? "comptes" : "compte"} à vérifier sur ${checks.length}` : "Aucun compte évalué.",
      ...audit], checks.length ? ["Comparer les jours couverts aux dates de publication avant de diffuser le bilan."] : [], []), limitations: [] };
  }
  if (/direction|synthèse|comité/i.test(question)) return respond([overview, score, ranking], [shoot, adapt]);
  if (/réseau|progress/i.test(question)) return respond([network, overview], [adapt]);
  if (/format|dna|tourn/i.test(question)) return respond([/tester|dna/i.test(question) ? dna : formats], [shoot, adapt]);
  if (/post|publication|contenu|pourquoi/i.test(question)) return respond([ranking, formats,
    result.evidence.length ? "Le classement mesure les réactions, sans isoler l’effet du sujet ou du format. Comparez deux versions du même sujet à durée de diffusion égale." : ""], [adapt]);
  const metric = indicators.find(item => question.toLowerCase().includes(item.label.toLowerCase()));
  if (metric) return respond([metric.label + " : " + metric.value + " · " + metric.change, referenceLabel, formats], [shoot]);
  return respond([overview, score, ranking, formats], result.recommendations);
}
