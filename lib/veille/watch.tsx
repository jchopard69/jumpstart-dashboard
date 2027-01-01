import {getSessionProfile,getUserTenants,requireAdmin,resolveActiveTenantId} from '@/lib/auth'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
import {notFound} from 'next/navigation'
import {sectors} from './sectors'
import {rank,type Entry} from './rank'
import './watch.css'

export type Search={tenantId?:string;sector?:string;net?:string;view?:string;account?:string;page?:string}
const date=(v:string)=>new Date(v).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Paris'})
const num=(v:number)=>v.toLocaleString('fr-FR',{maximumFractionDigits:1})
function idea(p:Entry,base:string){
  if(p.tip)return p.tip
  if(/quiz|guess|who is|qui est|devine/i.test(p.title))return 'Faire deviner la réponse en trois indices, puis dévoiler la solution avec une archive.'
  if(/behind|backstage|coulisse|inside/i.test(p.title))return 'Confier la caméra à une personne rarement visible et lui faire raconter les trente secondes avant le départ ou le lancement.'
  if(/best|top [0-9]|meilleur|rank/i.test(p.title))return 'Sélectionner trois temps forts de la semaine et inviter la communauté à choisir le prochain sujet à approfondir.'
  if(/record|historic|history/i.test(p.title))return 'Mettre le chiffre en perspective avec la précédente référence puis donner la parole à la personne qui a fait la différence.'
  if(p.kind==='Carrousel')return 'Construire un carrousel en trois cartes. '+base
  return base
}
export async function Watch({admin=false,query:q}:{admin?:boolean;query:Search}){
  const user=await getSessionProfile()
  const db=createSupabaseServiceClient()
  const names=Object.keys(sectors)
  const isAgency=user.role==='agency_admin'
  let tenant='',name='JumpStart Studio',slug=''
  if(admin)requireAdmin(user)
  else {
    tenant=(await resolveActiveTenantId(user,q.tenantId))||''
    if(!isAgency&&!(await getUserTenants(user.id)).some(c=>c.id===tenant))notFound()
    if(tenant){
      const {data}=await db.from('tenants').select('name,slug').eq('id',tenant).eq('is_active',true).maybeSingle()
      if(!data)notFound()
      slug=data.slug;name=data.name
    }
  }
  const inferred=names.findIndex(n=>sectors[n][0].split(' ').includes(slug))
  const index=isAgency&&/^\d$/.test(q.sector||'')?Number(q.sector):inferred<0?9:inferred
  const [,list,base]=sectors[names[index]]
  const handles=list.split(' ')
  const net=['instagram','tiktok'].includes(q.net||'')?q.net:''
  const view=q.view||'all'
  const link=(params:Record<string,string>)=>{
    const url=new URLSearchParams({sector:String(index),net:net||'',view,account:q.account||'',...params})
    if(tenant)url.set('tenantId',tenant)
    return (admin?'/admin/veille?':'/client/veille?')+url.toString()
  }
  const [results,health]=await Promise.all([
    db.from('js_watch_public').select('*').or('sector.eq.'+index+',and(sector.is.null,handle.in.('+handles.join(',')+'))').order('published',{ascending:false}).limit(800),
    db.from('js_watch_feeds').select('channel,status,collected,attempted').in('channel',handles.map(h=>'ig:'+h))
  ])
  if(results.error)throw new Error('Veille indisponible')
  const rows=rank(results.data as Entry[],Date.now())
  const recent=rows.filter(x=>x.fresh)
  const sources=Array.from(new Set(rows.map(r=>r.handle)))
  const filtered=rows.filter(p=>(!net||p.network===net)&&(!q.account||p.handle===q.account)&&
    (view==='hot'?p.standout:view==='recent'?p.fresh:view==='archive'?!p.fresh:true))
  const page=/^[1-9]\d?$/.test(q.page||'')?Number(q.page):1
  const last=rows.map(x=>x.observed).sort().pop()
  const live=health.data?.filter(s=>s.status==='ok').length||0
  return <main className="jsWatch">
    <header><small>{name} / VEILLE</small><h1>{names[index]}</h1>
      <p>Les publications à regarder cette semaine et des idées à tester avec votre équipe.</p>
      <div>{recent.length} contenus récents · {sources.length} comptes représentés {last?' · Dernier relevé le '+date(last):''}</div>
    </header>
    {isAgency&&<details className="watchNav" open={admin}><summary>Changer de secteur</summary><nav>{names.map((n,i)=><a key={n} aria-current={i===index} href={'/admin/veille?sector='+i}>{n}</a>)}</nav></details>}
    <nav aria-label="Réseau">{[['','Tous les réseaux'],['instagram','Instagram'],['tiktok','TikTok']].map(([v,l])=><a key={l} aria-current={net===v} href={link({net:v,account:''})}>{l} · {rows.filter(p=>!v||p.network===v).length}</a>)}</nav>
    <nav aria-label="Période et performances">{[['all','Sélection'],['hot','Signaux forts'],['recent','30 derniers jours'],['archive','Inspirations plus anciennes']].map(([v,l])=><a key={v} aria-current={view===v} href={link({view:v})}>{l}</a>)}</nav>
    <details className="watchNav"><summary>{q.account?'Filtre actif · @'+q.account:'Comptes et méthode de sélection'}</summary>
      <nav><a href={link({account:''})}>Tous</a>{sources.map(h=><a key={h} href={link({account:h,net:'',view:'all'})}>@{h}</a>)}</nav>
      <p>Relevés lundi, mercredi et vendredi. Instagram affiche les mentions J’aime et commentaires publics cumulés. TikTok affiche les vues arrondies relevées sur des pages publiques indexées, parfois en décalage. Aucun classement ne mélange ces deux indicateurs.</p>
      <p>Un signal fort indique au moins deux fois la médiane de cinq publications antérieures ou plus du même compte et réseau sur 45 jours. Il faut un post de moins de 14 jours et un relevé de moins de six jours. L’âge des posts et les budgets peuvent varier. Les autres exemples restent des inspirations.</p>
      <p>Flux Instagram disponibles au dernier passage · {live}/{handles.length}. Les comptes sans données publiques ou à accès limité ne sont pas classés.</p>
      {isAgency&&<p>{handles.map(h=>h+' · '+(health.data?.find(s=>s.channel==='ig:'+h)?.status||'en attente')).join(' / ')}</p>}
    </details>
    <p className="watchCount">{filtered.length} publications · Les signaux forts apparaissent en premier</p>
    {!filtered.length&&<aside>Aucun résultat vérifiable pour ces filtres. <a href={link({account:'',view:'all',net:''})}>Voir toutes les inspirations</a></aside>}
    <section>{filtered.slice((page-1)*12,page*12).map(p=>{
      const ig=p.network==='instagram'
      const url=ig?'https://www.instagram.com/'+(p.kind==='Reel'?'reel/':'p/')+p.post_id+'/':'https://www.tiktok.com/@'+p.handle+'/video/'+p.post_id
      const tip=idea(p,base)
      return <article key={p.network+p.post_id}>
        <div className="watchTop"><b className={ig?'watchIg':'watchTk'}>{ig?'Instagram':'TikTok'}</b><small>{date(p.published)}</small></div>
        <a className="watchHandle" href={link({account:p.handle})}>@{p.handle} · {p.kind}</a>
        <h2><a href={url} target="_blank" rel="noopener noreferrer">{p.title.slice(0,115)||'Découvrir la publication'}{p.title.length>115?'…':''} ↗</a></h2>
        <div><strong>{p.score===null?'Non communiqué':num(p.score)}</strong> {ig?'J’aime + commentaires':'vues estimées'}
          <small>{p.standout?'Signal fort':p.fresh?'Récent':'Inspiration'}{p.factor>0?' · × '+num(p.factor)+' vs médiane de '+p.n+' posts':''}</small>
          {p.gain!==null&&p.gain>0&&<small>+{num(p.gain)} en {Math.round(p.hours)} h</small>}
        </div>
        <aside><b>À adapter</b><p>{tip}</p></aside>
        <footer><a href={url} target="_blank" rel="noopener noreferrer">Voir le post ↗</a>
        {p.evidence&&/^https:\/\/[a-z\d.-]+\//i.test(p.evidence)&&<a target="_blank" rel="noopener noreferrer nofollow" href={p.evidence}>Source des chiffres</a>}
        {tenant&&!isAgency&&<a href={'/client/idees?tenantId='+tenant+'&inspiration='+encodeURIComponent(url+'\n'+tip)}>Proposer cette idée →</a>}</footer>
        <small>Relevé du {date(p.observed)}</small>
      </article>
    })}</section>
    <nav>{page>1&&<a href={link({page:String(page-1)})}>← Précédent</a>}{page*12<filtered.length&&<a href={link({page:String(page+1)})}>Suivant →</a>}</nav>
  </main>
}
