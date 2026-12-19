import type { ContentDnaResult } from "@/lib/content-dna";

export function ContentDnaCard({ dna }: { dna: ContentDnaResult }) {
  return <section className="space-y-4">
    <div><h3 className="text-lg font-semibold">Signaux créatifs · Content DNA</h3><p className="mt-1 text-sm text-muted-foreground">{dna.postsAnalyzed} publications examinées. Des pistes à tester, pas des recettes garanties.</p></div>
    <FormatList title="Par format" rows={dna.byFormat} />
    {new Set(dna.byFormatPlatform.map(row => row.platform)).size > 1 &&
      <FormatList title="Format × réseau" rows={dna.byFormatPlatform} />}
    {dna.patterns.length ? <ul className="divide-y divide-border">{dna.patterns.map(pattern => <li key={pattern.id} className="py-4"><p className="font-medium">{pattern.label}</p><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{pattern.detail}</p></li>)}</ul> : <p className="text-sm text-muted-foreground">Pas assez de contenus comparables pour dégager une piste créative.</p>}
    <p className="text-xs leading-relaxed text-muted-foreground">Les moyennes observées varient aussi selon le réseau, le sujet, l’âge du contenu et sa diffusion. Les écarts ne démontrent pas l’effet du format, de l’horaire ou de la légende. Horaires de cette analyse : UTC.</p>
  </section>;
}

function FormatList({ title, rows }: { title: string; rows: ContentDnaResult["byFormat"] }) {
  if (!rows.length) return null;
  return <div>
    <h4 className="font-medium">{title}</h4>
    {rows.some(row => row.sampleSize < 5) && <p className="text-sm text-amber-800">Moins de 5 publications · échantillon trop faible pour conclure.</p>}
    <ul className="divide-y">{rows.map(row => <li key={JSON.stringify([row.format, row.platform])} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
      <span>{row.label} · {row.sampleSize} {row.sampleSize === 1 ? "post" : "posts"}</span>
      <span>{row.avgEng == null ? "Interactions indisponibles" : `${row.avgEng.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} interactions en moyenne sur ${row.measured} mesures`}</span>
      <span className={row.reliability === "low" ? "rounded bg-amber-100 px-2 text-amber-900" : "rounded bg-muted px-2"}>{row.reliabilityLabel}</span>
    </li>)}</ul>
  </div>;
}
