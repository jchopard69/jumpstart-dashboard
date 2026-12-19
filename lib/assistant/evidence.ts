import type { Answer, Evidence } from "./schema";

export function resolveEvidence(answer: Answer, context: { evidence: Evidence[], incomplete: string[] }) {
  const wanted = new Set(answer.evidenceIds);
  const evidence = context.evidence.filter(card => wanted.has(card.id))
    .map(({ id, title, detail, date, url }) => ({ id, title, detail, date, url }));
  const limitations = [...answer.limitations];
  if (context.incomplete.length) limitations.push("Collecte partielle ou obsolète pour les comptes suivants : " + context.incomplete.join(", ") + ". Les comparaisons sont à interpréter avec prudence.");
  return { ...answer, limitations, evidenceIds: evidence.map(card => card.id), evidence };
}
