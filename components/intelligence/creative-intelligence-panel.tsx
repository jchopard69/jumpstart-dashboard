import type { CreativeIntelligence } from "@/lib/creative-intelligence";

const columns = [
  ["reproduce", "À reproduire", "bg-emerald-100 text-emerald-900"],
  ["test", "À tester", "bg-amber-100 text-amber-900"],
  ["stop", "À arrêter", "bg-rose-100 text-rose-900"]
] as const;
const number = (n: number | null) => n == null ? "N/D" : n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

function Evidence({ example }: { example: CreativeIntelligence["top"][number]["example"] }) {
  const title = example.excerpt || example.date.slice(0, 10) || "Voir la publication";
  return example.url ? <a className="break-words underline underline-offset-4" href={example.url} target="_blank" rel="noopener noreferrer">{title}</a> : <span>{title}</span>;
}

export function CreativeIntelligencePanel({ data }: { data: CreativeIntelligence }) {
  const hooks = data.hooks.filter(h => h.sampleSize).sort((a,b) => b.median! - a.median!);
  const bestHook = hooks.length > 1 && hooks[0].median! > hooks[1].median! ? hooks[0] : null;
  return <section className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-5 text-sm shadow-sm">
    <header>
      <p className="review-eyebrow">Analyse des publications</p>
      <h2 className="text-xl font-semibold">Ce qui marche vraiment</h2>
    </header>
    {data.sampleSize < 3 ? <p className="rounded-xl bg-muted p-4">Trois publications avec interactions mesurées sont nécessaires pour comparer les performances. Élargissez la période.</p> : <>
      <p>Médiane de la sélection <strong>{number(data.baseline)} interactions</strong> sur {data.sampleSize} publications. L’indice 100 correspond à cette médiane.</p>
      <div className="grid gap-3 md:grid-cols-3">
        {columns.map(([key, title, tone]) => <div key={key} className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <h3 className={`mb-2 w-fit rounded-full px-3 py-1 font-semibold ${tone}`}>{title}</h3>
          {!data.matrix[key].length && <p className="text-muted-foreground">Aucun format</p>}
          {data.matrix[key].map(item => <div key={item.label} className="border-t py-2">
            <strong>{item.label}</strong>
            <p>Médiane {number(item.median)} interactions · {item.sampleSize} posts</p>
            {item.index != null && <p>Indice {number(item.index)}</p>}
            {item.sampleSize < 5 && <small className="rounded-full bg-amber-50 px-2 py-1 text-amber-800">À confirmer</small>}
            {item.example && <div className="mt-2 text-xs"><Evidence example={item.example} /></div>}
          </div>)}
        </div>)}
      </div>
      {(["hooks", "bands"] as const).map(key => <div key={key} className="overflow-x-auto">
        <h3 className="mb-2 font-semibold">{key === "hooks" ? "Accroches gagnantes" : "Longueur optimale de la légende"}</h3>
        <ul className="divide-y">
          {(key === "hooks" ? hooks : data.bands.filter(row => row.sampleSize).sort((a,b) => b.median! - a.median!)).map(item =>
            <li key={item.label} className="grid gap-2 py-3 sm:grid-cols-2">
              <div><strong>{item.label}</strong>
                {(data.winner === item || bestHook === item) && <span className="ml-2 text-teal-800">Meilleure médiane</span>}
                {item.example && <div className="mt-1 text-xs text-slate-600"><Evidence example={item.example} /></div>}
              </div>
              <p>Médiane de {number(item.median)} interactions · {item.sampleSize} publications
                {item.sampleSize < 5 && <span className="ml-2 inline-block rounded-full bg-amber-50 px-2 text-xs text-amber-900">À confirmer</span>}
              </p>
            </li>)}
        </ul>
      </div>)}
    </>}
    <div className="space-y-3">
      <h3 className="font-semibold">Contenus les plus partagés</h3>
      {!data.byFormat.length ? <p>Partages et enregistrements non mesurés sur ces réseaux</p> : <>
        {!data.top.length && <p>Aucun partage mesuré sur cette période.</p>}
        {data.top.map((post, i) => <div className="break-words border-t pt-3" key={i}>
          <p className="font-medium">{post.label} · Partages {number(post.shares)} · Enregistrements {number(post.saves)}</p>
          <Evidence example={post.example} />
        </div>)}
      </>}
    </div>
  </section>;
}
