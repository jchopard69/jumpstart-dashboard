import type { Evidence } from "@/lib/assistant/schema";

export function EvidenceCards({ cards }: { cards: Evidence[] }) {
  if (!cards.length) return null;
  return <section>
    <h3 className="mb-2 font-semibold">Sources vérifiées</h3>
    <ul className="grid gap-3 sm:grid-cols-2">
      {cards.map(card => <li key={card.id} className="rounded-xl border bg-muted/30 p-3 text-sm">
        <strong>{card.title}</strong>
        <p>{card.detail}</p>
        {card.date && <time className="text-muted-foreground" dateTime={card.date}>{new Date(card.date).toLocaleDateString("fr-FR")}</time>}
        {card.url && <a className="block font-medium underline" target="_blank" rel="noopener noreferrer" href={card.url}>Voir la publication ↗</a>}
      </li>)}
    </ul>
  </section>;
}
