import type { CreativeIntelligence } from "@/lib/creative-intelligence";

const columns = [
  ["reproduce", "Reproduire", "bg-emerald-100 text-emerald-900"],
  ["test", "Tester", "bg-amber-100 text-amber-900"],
  ["stop", "Abandonner", "bg-rose-100 text-rose-900"]
] as const;
const number = (n: number | null) => n == null ? "N/D" : n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

function Evidence({ example }: { example: CreativeIntelligence["top"][number]["example"] }) {
  const title = example.excerpt || example.date.slice(0, 10) || "Voir la publication";
  return example.url ? <a className="break-words underline underline-offset-4" href={example.url} target="_blank" rel="noopener noreferrer">{title}</a> : <span>{title}</span>;
}

export function CreativeIntelligencePanel({ data }: { data: CreativeIntelligence }) {
  return <section className="space-y-6 rounded-2xl border bg-card p-5 text-sm shadow-soft">
    <header>
      <p className="review-eyebrow">Module 04</p>
      <h2 className="text-xl font-semibold">Creative Intelligence</h2>
    </header>
    {data.sampleSize < 3 ? <p className="rounded-xl bg-muted p-4">Trois publications avec interactions mesurées sont nécessaires pour comparer les performances. Élargissez la période.</p> : <>
      <p>Médiane de la sélection <strong>{number(data.baseline)} interactions</strong> sur {data.sampleSize} publications. L’indice 100 correspond à cette médiane.</p>
      <div className="grid gap-3 md:grid-cols-3">
        {columns.map(([key, title, tone]) => <div key={key} className="rounded-xl border p-3">
          <h3 className={`mb-2 w-fit rounded-full px-3 py-1 font-semibold ${tone}`}>{title}</h3>
          {!data.matrix[key].length && <p className="text-muted-foreground">Aucun format</p>}
          {data.matrix[key].map(item => <div key={item.label} className="border-t py-2">
            <strong>{item.label}</strong>
            <p>Médiane {number(item.median)} · n = {item.sampleSize}</p>
            <p>Indice {number(item.index)}</p>
          </div>)}
        </div>)}
      </div>
      {(["hooks", "bands"] as const).map(key => <div key={key} className="overflow-x-auto">
        <h3 className="mb-2 font-semibold">{key === "hooks" ? "Types d’accroches (hooks)" : "Longueur de légende optimale"}</h3>
        <table className="w-full text-left tabular-nums">
          <thead className="text-xs text-muted-foreground"><tr><th>Catégorie</th><th>Posts</th><th>Médiane</th><th>Indice</th></tr></thead>
          <tbody>{data[key].map(item => <tr key={item.label} className="border-t">
            <td className="max-w-56 py-3 pr-3">
              {item.label}
              {data.winner === item && <span className="ml-2 text-emerald-700">Meilleure médiane</span>}
              {"example" in item && item.example && <div className="break-words text-xs text-muted-foreground"><Evidence example={item.example} /></div>}
            </td>
            <td className="pr-3">{item.sampleSize}
              {item.sampleSize > 0 && item.reliability === "low" && <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-900">Faible</span>}
            </td>
            <td>{number(item.median)}</td><td>{number(item.index)}</td>
          </tr>)}</tbody>
        </table>
      </div>)}
    </>}
    <div className="space-y-3">
      <h3 className="font-semibold">Contenus les plus partagés / enregistrés</h3>
      {!data.byFormat.length ? <p>Partages non mesurés sur ces réseaux</p> : <>
        {data.byFormat.map(({ format, rates }) => <div key={format} className="rounded-xl bg-muted p-3">
          <strong>{format}</strong>
          {rates.map(rate => (rate.shares || rate.saves) && <p key={rate.base}>
            Par {rate.base === "views" ? "vue" : "impression"} · {(["shares", "saves"] as const).map(metric => {
              const value = rate[metric];
              return value && <span className="mr-3" key={metric}>{metric === "shares" ? "Partages" : "Enregistrements"} {number(value.percent)} % (n = {value.sampleSize})</span>;
            })}
          </p>)}
          {rates.every(r => !r.shares && !r.saves) && <p>Taux indisponible sans vues ou impressions positives.</p>}
        </div>)}
        {!data.top.length && <p>Aucune action enregistrée parmi les mesures disponibles.</p>}
        {data.top.map((post, i) => <div className="break-words border-t pt-3" key={i}>
          <p className="font-medium">{post.label} · Partages {number(post.shares)} · Enregistrements {number(post.saves)}</p>
          <Evidence example={post.example} />
        </div>)}
      </>}
    </div>
  </section>;
}
