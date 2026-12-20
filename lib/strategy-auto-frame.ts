import type { StrategyProfile } from "./client-strategy";
import type { ContentDnaResult } from "./content-dna";
import type { BestTimeData } from "./best-time";

const rhythms: Record<string, string> = {
  instagram: "2 Reels et 1 carrousel",
  facebook: "1 reportage photo et 1 question ouverte",
  youtube: "1 Short et 1 entretien court",
  linkedin: "1 retour d’expérience et 1 document illustré",
  twitter: "2 réactions à chaud et 1 fil explicatif",
  tiktok: "2 vidéos en coulisses et 1 réponse filmée",
};

const lines = (text?: string | null) => text?.split(/\r?\n/).map(s => s.trim()).filter(Boolean) ?? [];

export function buildDeterministicStrategyFrame({ profile, dna, networks, bestTimes }: {
  profile: Partial<StrategyProfile> | null;
  dna: ContentDnaResult;
  networks: string[];
  bestTimes: BestTimeData[];
}) {
  const format = dna.byFormat.find(f => f.measured >= 5 && (f.avgEng ?? 0) > 0)?.label;
  const goals = lines(profile?.current_quarter_objectives);
  const pillars = lines(profile?.editorial_pillars);
  const cadence = Array.from(new Set(networks), network => ({
    network, rhythm: rhythms[network] ?? "1 portrait et 1 conseil pratique",
    slots: bestTimes.filter(t => t.platforms.includes(network)).map(t =>
      [t.accountName, t.bestDay + " " + t.bestHour.replace(/\u2013/g, " à ") + " (" + t.timeZone + ")"].filter(Boolean).join(" · ")),
  }));
  const focus = profile?.monthly_focus?.trim() || profile?.offer_focus?.trim() || "les coulisses de l’équipe";
  const push = (format ? "Reprendre le format « " + format + " »" : "Lancer une série de portraits") +
    " autour de ce thème : " + focus + ". Ouvrir chaque épisode sur un geste concret.";
  return {
    cap: profile?.positioning?.trim() || profile?.monthly_focus?.trim() || "Faire découvrir les coulisses de l’équipe avec une série hebdomadaire.",
    goals: [...goals, ...[
      "Publier un épisode chaque semaine pendant 8 semaines.",
      "Répondre en vidéo à 6 questions de la communauté.",
      "Publier 3 guides pratiques à partager."
    ].filter(g => !goals.includes(g)).slice(0, Math.max(0, 2 - goals.length))],
    savedGoals: goals.length,
    pillars: [...pillars, ...[
      "Coulisses · Montrer une préparation de bout en bout pour rapprocher le public de l’équipe.",
      "Savoir-faire · Décomposer un geste en trois étapes que chacun peut essayer.",
      "Voix du public · Partir d’une question reçue pour inviter d’autres témoignages."
    ].slice(0, Math.max(0, 3 - pillars.length))],
    push, test: "Filmer deux ouvertures pour le même sujet. Comparer une question face caméra et une démonstration sans introduction.",
    cadence,
    actions: [
      ["Choisir trois sujets sur " + focus, "Client", "Jours 1 à 5", "Trois sujets et leurs intervenants confirmés"],
      [push, "Partagé", "Jours 6 à 12", "Deux épisodes prêts à diffuser"],
      ["Publier les deux variantes de l’ouverture à une semaine d’intervalle", "JumpStart", "Jours 13 à 23", "Deux publications comparables sur le même réseau"],
      ["Comparer les réactions à durée égale et relire les commentaires", "Partagé", "Jours 24 à 30", "Une accroche retenue pour la prochaine série"],
    ],
  };
}
export type StrategyFrame = ReturnType<typeof buildDeterministicStrategyFrame>;
