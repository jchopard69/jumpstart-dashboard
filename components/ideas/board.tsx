'use client'
import {useState} from 'react'
import {useRouter} from 'next/navigation'
import {PostImage} from '../review/post-preview'
import {PLATFORM_LABELS} from '@/lib/types'
import type {ReviewPost} from '@/lib/monthly-review'
import {stages,type Stage} from '@/lib/ideas/rules'
import {propose,answer} from '@/lib/ideas/actions'

export type Idea={id:string;client:string;message:string;reply:string;revision:number;created:string;updated:string;status:Stage;post:ReviewPost|null}
const date=(v:string)=>new Date(v).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Paris'})
function Preview({post:p}:{post:ReviewPost}){
  return <span className="ideaPreview"><PostImage post={p}/><span><b>{PLATFORM_LABELS[p.platform]} · {p.format}</b>
    <small>{date(p.date)} {p.engagements!=null&&' · '+p.engagements.toLocaleString('fr-FR')+' interactions'}</small>
    <span className="ideaExcerpt">{p.caption||'Sans légende'}</span></span></span>
}
function ResponseForm({idea}:{idea:Idea}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const router=useRouter()
  return <form onSubmit={async e=>{
    e.preventDefault()
    const f=new FormData(e.currentTarget)
    setBusy(true)
    try{
      const err=await answer(idea.id,idea.revision,String(f.get('stage')),String(f.get('reply')))
      setError(err)
      if(!err)router.refresh()
    }catch{setError('Connexion interrompue. Vérifiez le suivi.')}finally{setBusy(false)}
  }}>
    <label>Décision<select name="stage" defaultValue={idea.status==='received'?'working':idea.status}>
      {Object.entries(stages).slice(1).map(([v,s])=><option key={v} value={v}>{s}</option>)}
    </select></label>
    <label>Réponse visible par le client<textarea name="reply" required maxLength={1500} defaultValue={idea.reply}/></label>
    {error&&<p role="alert">{error}</p>}<button disabled={busy}>{busy?'Enregistrement…':'Enregistrer la réponse'}</button>
  </form>
}
export function Board({inspiration,tenant,name,posts,source,ideas,admin,preview}:{inspiration:string;preview:boolean;tenant:string;name:string;posts:ReviewPost[];source:string;ideas:Idea[];admin:boolean}){
  const [selected,select]=useState(posts.find(p=>p.id===source))
  const [message,setMessage]=useState(inspiration),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
  const [query,search]=useState(''),[limit,expand]=useState(3),[filter,setFilter]=useState(''),[term,setTerm]=useState('')
  const [key,setKey]=useState('')
  const router=useRouter()
  const matches=posts.filter(p=>(PLATFORM_LABELS[p.platform]+' '+p.caption+' '+p.format).toLowerCase().includes(query.trim().toLowerCase()))
  const rows=ideas.filter(i=>(!filter||filter===i.status)&&(i.client+' '+i.message+' '+i.reply).toLowerCase().includes(term.trim().toLowerCase()))
  return <>
    <header><small>{admin?'JumpStart Studio':name} / Studio créatif</small>
      <h1>{admin?'Idées clients':'Qu’est-ce qu’on crée ensuite ?'}</h1>
      <p>{admin?'Chaque réponse apparaît dans l’espace du client concerné.':'Choisissez une publication à revisiter ou partagez une idée avec JumpStart.'}</p>
      <a href={admin?'/admin/planning':'#suivi'}>{admin?'Ouvrir le planning →':'Voir le suivi ↓'}</a>
    </header>
    {!admin&&<div className="ideaGrid">
      {posts.length>0&&<div><h2>Vos contenus récents</h2><p>Les 30 derniers jours · par nombre d’interactions{posts.length>=150?' · 150 derniers posts':''}</p>
        <input type="search" placeholder="Rechercher un sujet, un réseau…" aria-label="Chercher une publication" value={query} onChange={e=>{search(e.target.value);expand(3)}}/>
        {!matches.length&&<p>Aucun résultat. Vous pouvez envoyer une idée libre.</p>}
        {matches.slice(0,limit).map(p=><button type="button" className="ideaChoice" key={p.id} aria-pressed={selected?.id===p.id} onClick={()=>{select(p);setNotice('');document.getElementById('composer')?.scrollIntoView({block:'nearest'})}}><Preview post={p}/></button>)}
        {limit<matches.length&&<button className="ideaMore" onClick={()=>expand(limit+6)}>Voir plus de contenus ↓</button>}
      </div>}
      <form id="composer" onSubmit={async e=>{
        e.preventDefault()
        if(busy||preview)return
        const request=key||crypto.randomUUID()
        setKey(request);setBusy(true);setNotice('')
        try{
          const err=await propose(tenant,selected?.id||'',message,request)
          if(err){setNotice(err);return}
          setNotice('Idée reçue par JumpStart. Suivez sa progression ci-dessous.')
          setMessage('');select(undefined);setKey('');setFilter('');setTerm('')
          if(!source)router.replace('/client/idees?tenantId='+tenant,{scroll:false});router.refresh()
        }catch{setNotice('Envoi non confirmé. Consultez le suivi avant de réessayer.')}finally{setBusy(false)}
      }}>
        <h2>{selected?'À partir de ce post':'Votre idée'}</h2>
        {selected?<><Preview post={selected}/><button type="button" className="ideaMore" onClick={()=>select(undefined)}>Retirer la référence ×</button></>:source&&!posts.some(p=>p.id===source)&&<p>Référence indisponible</p>}
        <label>Que souhaitez-vous proposer ?<textarea rows={5} value={message} disabled={busy} maxLength={1500} required placeholder="Par exemple, reprendre le format micro-trottoir au prochain match, cette fois avec les supporters." onChange={e=>{setMessage(e.target.value);setNotice('')}}/></label>
        <small>Visible par votre équipe et JumpStart. Aucun post ne sera publié.</small>
        {preview&&<p>Aperçu agence · envoi désactivé</p>}<button disabled={preview||busy||!message.trim()}>{busy?'Envoi…':'Proposer à JumpStart →'}</button>
        <p role="status">{notice}</p>
      </form>
    </div>}
    <section id="suivi"><h2>{admin?'Boîte de réception':'Suivi des idées'}</h2>
      <div className="ideaFilters"><input aria-label="Rechercher dans le suivi" placeholder={admin?'Client ou mot-clé':'Rechercher une idée'} value={term} onChange={e=>setTerm(e.target.value)}/>
      <select aria-label="Filtrer par décision" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Tous les statuts</option>{Object.entries(stages).map(([v,s])=><option key={v} value={v}>{s}</option>)}</select></div>
      {!rows.length&&<p>{ideas.length?'Aucune idée pour cette recherche sur cette page.':'Les propositions et les réponses apparaîtront ici.'}</p>}
      {rows.map(i=><article key={i.id+i.revision}>
        <small>{i.client} · {date(i.created)}</small><strong data-stage={i.status}>{stages[i.status]}</strong>
        <p>{i.message}</p>
        {i.post&&(i.post.url?<a href={i.post.url} target="_blank" rel="noopener noreferrer"><Preview post={i.post}/>Voir le post ↗</a>:<Preview post={i.post}/>)}
        {i.reply&&<blockquote><b>JumpStart · {date(i.updated)}</b><p>{i.reply}</p></blockquote>}
        {admin&&<details><summary>{i.reply?'Modifier la réponse':'Répondre au client'}</summary><ResponseForm idea={i}/></details>}
      </article>)}
    </section>
  </>
}
