import type { StrategyProfile } from "./client-strategy";
import type { JumpStartScore } from "./scoring";
import type { ContentDnaResult } from "./content-dna";
import type { BestTimeData } from "./best-time";
import { describeSample } from "./content-performance";

type Input = {
  profile: Pick<StrategyProfile, "current_quarter_objectives"> | null;
  score: JumpStartScore | null;
  dna: ContentDnaResult;
  bestTimes: BestTimeData[];
  activeAccounts: number;
  postCount: number;
};

const experiments: Record<string, string> = {
  growth: "Terminer une publication par une invitation à suivre le compte et relever les nouveaux abonnements.",
  reach: "Tester une accroche centrée sur un besoin client et comparer la portée au contenu précédent.",
  engagement: "Conclure par une question précise et comparer les interactions au contenu précédent.",
  consistency: "Répartir les publications dans le calendrier et vérifier les dates de diffusion.",
  momentum: "Reprendre un sujet récent avec un angle inédit et comparer les vues des deux versions.",
};

export function buildDeterministicStrategyFrame(input: Input) {
  const { profile, postCount, activeAccounts, dna } = input;
  const score = postCount ? input.score : null;
  const lever = score?.primaryLever;
  const leverValue = Math.round(lever?.value ?? 0);
  const scoreSummary = score && {
    score: score.global, version: score.version, strength: score.strength, primaryLever: score.primaryLever,
  };
  const top = (groups: ContentDnaResult["byFormat"]) => groups
    .filter(group => group.measured > 0 && group.avgEng != null && group.avgEng > 0)
    .slice(0, 2)
    .map(group => ({
      label: group.label, n: group.measured, avgEng: group.avgEng!,
      ...describeSample(group.measured),
      warning: group.measured < 5 ? "Moins de 5 posts mesurés, tendance à confirmer." : null,
    }));
  const winningFormats = postCount ? [...top(dna.byFormat), ...top(dna.byFormatPlatform)] : [];
  const winner = winningFormats[0];
  const slots = postCount ? input.bestTimes.filter(t => t.totalPostsAnalyzed >= 5).map(t => ({
    account: [t.accountName, t.platforms[0]].filter(Boolean).join(" · "),
    window: t.bestDay + " " + t.bestHour.replace(/\u2013/g, " à ") + " (" + t.timeZone + ")",
    n: t.bestSlotCount, total: t.totalPostsAnalyzed, metric: t.metricLabel,
  })) : [];
  const slot = slots[0];
  const target = postCount ? postCount + Number(lever?.key === "consistency") : null;
  const priorityObjectives = profile?.current_quarter_objectives?.split(/\r?\n/).map(s => s.trim()).filter(Boolean) ?? [];
  if (target) {
    const suggestions = [
      ...(lever && leverValue < 100 ? [`Viser au moins ${leverValue + 1}/100 sur le levier « ${lever.label} » (actuellement ${leverValue}/100).`] : []),
      `Publier ${target} contenus sur les 30 prochains jours.`,
      `Suivre les interactions des ${target} contenus prévus pour comparer les formats.`,
    ];
    for (const goal of suggestions) {
      if (priorityObjectives.length >= 2) break;
      if (!priorityObjectives.includes(goal)) priorityObjectives.push(goal);
    }
  }
  const concreteActions = postCount ? [
    lever ? `${lever.label} (${leverValue}/100). ${experiments[lever.key]}`
      : `Planifier la semaine à partir du rythme observé de ${postCount} posts en 30 jours.`,
    winner ? `Tester une variante du format « ${winner.label} » et comparer ses interactions aux ${winner.n} posts mesurés.`
      : `Vérifier la remontée des interactions des ${postCount} posts avant de privilégier un format.`,
    slot ? `Programmer un test sur ${slot.account} le ${slot.window} et comparer les résultats sur le même compte.`
      : `Relever les horaires et les résultats des ${postCount} posts pour préparer un test de créneaux.`,
  ] : [];
  return {
    source: profile ? "profile_plus_data" as const : "auto_generated" as const,
    mention: profile ? null : "Cadre généré automatiquement à partir des performances réelles, personnalisable dans l'administration",
    priorityObjectives: priorityObjectives.slice(0, 3), winningFormats, concreteActions, scoreSummary,
    recommendedCadence: { postCount, activeAccounts, target, slots },
  };
}

export type StrategyFrame = ReturnType<typeof buildDeterministicStrategyFrame>;
