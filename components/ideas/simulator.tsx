'use client'
import {useState} from 'react'
import {bands,objectives,scenario,type Observation} from '@/lib/ideas/scenario'

const fmt=(n:number)=>Math.round(n).toLocaleString('fr-FR')
const input='block w-full min-w-0 rounded-xl bg-white border border-slate-200 p-3 mt-1 text-slate-900'
export function Simulator({posts,accounts,tenant,period,now}:{posts:Observation[];accounts:{id:string;name:string}[];tenant:string;period:string;now:number}){
  const [account,pick]=useState(accounts[0]?.id||'')
  const [metric,objective]=useState(objectives[0])
  const [volume,quantity]=useState(4)
  const [choice,choose]=useState<string[]>([])
  const [copy,setCopy]=useState('')
  const groups=bands(posts,account,metric,now)
  const valid=groups.filter(g=>g.eligible)
  const selected=[0,1].map(i=>valid.find(g=>g.format===choice[i])??valid[i]).filter(Boolean)
  const total=(i:number)=>scenario(selected[i],volume)!.middle
  const gap=selected.length===2?total(0)-total(1):0
  const best=gap>0?0:1
  const max=Math.max(1,...selected.map(g=>g.high))
  const finding=gap===0?(selected.length===1?'Un seul format dispose de suffisamment de données.':'Les deux scénarios donnent le même total arrondi.'):
    'À volume égal, le scénario '+selected[best].format+' représente '+fmt(Math.abs(gap))+' '+metric.toLowerCase()+' de plus sur la base des médianes.'
  const summary=[accounts.find(a=>a.id===account)?.name+' · '+period, ...selected.map((g,i)=>volume+' × '+g.format+' ≈ '+fmt(total(i))+' '+metric.toLowerCase()+' (médiane sur '+g.n+' posts)'),finding,'Estimation indicative sur les cumuls de publications de 7 jours ou plus. Les budgets et sujets peuvent différer.'].join('\n')
  return <section id="simulateur" className="scroll-mt-20 rounded-3xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-5 text-slate-950 shadow-sm sm:p-7">
    <div className="text-xs font-bold uppercase tracking-widest text-violet-700">JumpStart Intelligence · {period}</div>
    <h2 className="my-2 text-2xl font-bold tracking-tight">Quels formats privilégier ?</h2>
    <p className="text-sm text-slate-600">Comparez le même nombre de publications sur un seul compte, à partir de vos propres résultats.</p>
    <div className="my-5 grid gap-3 text-sm font-medium sm:grid-cols-3">
      <label>Compte<select className={input} value={account} onChange={e=>{pick(e.target.value);choose([]);setCopy('')}}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>Objectif<select className={input} value={metric} onChange={e=>{objective(e.target.value);choose([]);setCopy('')}}>{objectives.map(m=><option key={m}>{m}</option>)}</select></label>
      <label>Publications par scénario<select className={input} value={volume} onChange={e=>{quantity(Number(e.target.value));setCopy('')}}>{Array.from({length:12},(_,i)=><option key={i}>{i+1}</option>)}</select></label>
    </div>
    <div className="grid gap-4 sm:grid-cols-2" aria-live="polite">
      {selected.map((g,i)=>{
        const stats=scenario(g,volume)!
        return <article key={i} className="rounded-2xl border border-violet-100 bg-white p-4">
          <label className="text-sm font-bold">Scénario {i?'B':'A'}
            <select className={input} value={g.format} onChange={e=>{
              const next=selected.map(x=>x.format)
              if(next[1-i]===e.target.value)next[1-i]=g.format
              next[i]=e.target.value;choose(next);setCopy('')
            }}>{valid.map(x=><option key={x.format}>{x.format}</option>)}</select>
          </label>
          <div className="mt-4"><b className="text-3xl tracking-tight">≈ {fmt(stats.middle)}</b> {metric.toLowerCase()}</div>
          <div className="my-3 h-2 rounded-full bg-slate-100"><div className={'h-full rounded-full '+(i?'bg-teal-600':'bg-violet-600')} style={{width:100*g.middle/max+'%'}}/></div>
          <p className="text-sm">Repères bas et haut · {fmt(stats.low)} à {fmt(stats.high)}</p>
          <p className="mb-3 text-xs text-slate-600">{g.n} posts mesurés · médiane de {g.middle.toLocaleString('fr-FR')} par post</p>
          {g.example.url&&<a href={g.example.url} target="_blank" rel="noopener noreferrer" className="text-sm underline">Exemple proche de la médiane ↗</a>}
          <a className="mt-2 block text-sm font-bold text-violet-700" href={'/client/idees?tenantId='+tenant+'&source='+g.example.id}>Proposer une variante →</a>
        </article>
      })}
    </div>
    {selected.length>0&&<div className="mt-4 rounded-2xl bg-slate-950 p-5 text-white">
      <p className="font-semibold">{finding}</p>
      {gap!==0&&<p className="mt-2 text-sm text-slate-200">Test conseillé · déclinez un même sujet dans les deux formats, à budget comparable. Comparez les {metric.toLowerCase()} après sept jours.</p>}
      <button className="mt-4 rounded-xl bg-white px-4 py-2 text-sm font-bold text-slate-950" onClick={async()=>{try{await navigator.clipboard.writeText(summary);setCopy('Copié')}catch{setCopy('manual')}}}>Copier pour la réunion</button> <span role="status">{copy==='manual'?<textarea className={input} readOnly aria-label="Résumé à copier" value={summary}/>:copy}</span>
    </div>}
    {valid.length<2&&<p className="mt-4 text-sm">Il faut 8 publications mesurées par format pour afficher un scénario. {groups.filter(g=>!g.eligible).map(g=>g.format+' ('+g.n+'/8)').join(' · ')} <a className="font-semibold underline" href={'/client/intelligence?tenantId='+tenant+'&accountId='+account+'&preset=last_90_days#simulateur'}>Explorer 90 jours</a></p>}
    <details className="mt-4 text-sm text-slate-600"><summary className="cursor-pointer">Comment lire ces estimations ?</summary>
      <p className="mt-2">Seuls les posts publiés depuis au moins sept jours dans la période sélectionnée sont retenus. Les cumuls disponibles peuvent couvrir des durées différentes et inclure du contenu sponsorisé. Les repères multiplient le premier quartile, la médiane et le troisième quartile par le nombre choisi. Ces scénarios supposent des performances similaires par post. Ils ne constituent ni un intervalle de confiance ni une garantie de résultat.</p>
    </details>
  </section>
}
