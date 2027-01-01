export type Account={id:string,platform:string,account_name:string,external_account_id:string}
export type Target={id:string,text:string,external:string,platform:string,result?:string,cover?:string,offset?:number,container?:string,transfer?:string}
export type Input={id:string,tenant_id:string,title:string,caption:string,media:string,kind?:string,targets:Target[],state:string,due:string,rev:number}
export function normalize(p:Input, accounts:Account[], hosts:string[]) {
 const date=new Date(p.due)
 if (!Number.isFinite(date.valueOf()) || (p.state==='scheduled' && date.valueOf()<=Date.now())) throw Error('Date invalide ou passée')
 if(!['draft','review','scheduled'].includes(p.state)||!p.title.trim()||p.title.length>140||typeof p.caption!=='string'||p.caption.length>10000) throw Error('Vérifier le contenu')
 if(!Array.isArray(p.targets)||!p.targets.length||p.targets.length>16||new Set(p.targets.map(t=>t.id)).size!==p.targets.length) throw Error('Sélection de comptes invalide')
 const kind=p.kind||'post'
 if(!['post','reel'].includes(kind)|| (kind==='reel'&&!p.media&&p.state==='scheduled')) throw Error('Vidéo requise')
 function check(media:string){
  const u=new URL(media)
  if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts.includes(u.hostname)) throw Error('Hôte média non autorisé')
 }
 if(p.media&&!p.media.startsWith('https://dashboard.jumpstartstudio.fr/api/planning/media/stream?')) check(p.media)
 const targets=p.targets.map(t=>{
  const a=accounts.find(a=>a.id===t.id)
  if(!a||typeof t.text!=='string'||t.text.length>10000||!(t.text||p.caption).trim()) throw Error('Compte ou texte invalide')
  if(p.state==='scheduled'&&a.platform==='instagram'&&(!p.media|| (t.text||p.caption).length>2200)) throw Error('Instagram exige un média et une légende de 2 200 caractères maximum')
  if(p.state==='scheduled'){
   if(!['facebook','instagram','linkedin','twitter'].includes(a.platform)||(a.platform==='twitter'&&p.media))throw Error('Format non pris en charge')
   if(a.platform==='linkedin'&&(t.text||p.caption).length>3000)throw Error('Texte LinkedIn trop long')
   if(kind==='reel'&&((t.cover&&!['instagram','linkedin'].includes(a.platform))||(t.offset!=null&&a.platform!=='instagram')))throw Error('Miniature incompatible')
  }
  const cover=kind==='reel'?t.cover||'':''
  const offset=kind==='reel'?t.offset:undefined
  if(cover) check(cover)
  if(offset!==undefined&&(cover||!Number.isSafeInteger(offset)||offset<0)) throw Error('Miniature invalide')
  return {id:a.id,cover,offset,text:t.text,external:a.external_account_id,platform:a.platform}
 })
 return {kind,title:p.title.trim(),caption:p.caption,media:p.media||'',targets,due:date.toISOString(),state:p.state}
}
export async function publish(a:Account,text:string,media:string,token:string,version:string,send=fetch){
 if(!/^v\d+\.\d+$/.test(version)||!/^\d+$/.test(a.external_account_id)) throw Error('Configuration Meta')
 async function post(id:string,endpoint:string,fields:Record<string,string>){
  const response=await send('https://graph.facebook.com/'+version+'/'+id+'/'+endpoint,{
   method:'POST',headers:{Authorization:'Bearer '+token},body:new URLSearchParams(fields),
   redirect:'error',signal:AbortSignal.timeout(12000)
  })
  const json=await response.json()
  if(!response.ok||!json.id||!/^\d+(_\d+)?$/.test(json.id)) throw Error('Réponse à vérifier')
  return String(json.id)
 }
 const id=a.external_account_id
 if(a.platform==='facebook') return media?post(id,'photos',{url:media,caption:text}):post(id,'feed',{message:text})
 if(a.platform==='instagram'&&media){
  const container=await post(id,'media',{image_url:media,caption:text})
  return post(id,'media_publish',{creation_id:container})
 }
 throw Error('Manuel')
}

export async function reelStep(t:Target, video:string, caption:string,token:string,version:string,send=fetch):Promise<Target>{
 if(t.platform!=='instagram'||!/^v\d+\.\d+$/.test(version)||!/^\d+$/.test(t.external)) throw Error('Configuration Reel')
 async function call(path:string,body?:Record<string,string>){
  const r=await send('https://graph.facebook.com/'+version+'/'+path,{
   method:body?'POST':'GET',body:body?new URLSearchParams(body):undefined,
   headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(12000)
  })
  if(!r.ok) throw Error('Erreur Meta')
  return r.json()
 }
 if(!t.container){
  const body:Record<string,string>={video_url:video,media_type:'REELS',caption}
  if(t.cover)body.cover_url=t.cover
  else if(t.offset!==undefined)body.thumb_offset=String(t.offset)
  const {id}=await call(t.external+'/media',body)
  if(!id||!/^\d+$/.test(id))throw Error('Conteneur invalide')
  return {...t,container:String(id)}
 }
 if(!/^\d+$/.test(t.container))throw Error('Identifiant invalide')
 const {status_code}=await call(t.container+'?fields=status_code')
 if(status_code==='IN_PROGRESS')return t
 if(status_code!=='FINISHED')throw Error('Traitement à contrôler')
 const {id}=await call(t.external+'/media_publish',{creation_id:t.container})
 if(!id||!/^\d+$/.test(id))throw Error('Publication à contrôler')
 return {...t,result:'Publié · '+id}
}

export async function publishText(platform:string,external:string,text:string,token:string,version:string,send=fetch,asset?:string){
 const headers:Record<string,string>={Authorization:'Bearer '+token,'Content-Type':'application/json'}
 const options={method:'POST',headers,signal:AbortSignal.timeout(12000),redirect:'error' as const}
 if(platform==='twitter'){
  const r=await send('https://api.x.com/2/tweets',{...options,body:JSON.stringify({text})})
  const id=(await r.json()).data?.id
  if(!r.ok||!id)throw Error('Échec X')
  return String(id)
 }
 if(platform!=='linkedin'||!/^\d+$/.test(external))throw Error('Organisation invalide')
 headers['LinkedIn-Version']=version
 headers['X-Restli-Protocol-Version']='2.0.0'
 const body={...(asset?{content:{media:{id:asset}}}:{}),author:'urn:li:organization:'+external,commentary:text.replace(/[|{}@\[\]()<>*~_\\]/g,'\\$&'),visibility:'PUBLIC',distribution:{feedDistribution:'MAIN_FEED',targetEntities:[],thirdPartyDistributionChannels:[]},lifecycleState:'PUBLISHED',isReshareDisabledByAuthor:false}
 const r=await send('https://api.linkedin.com/rest/posts',{...options,body:JSON.stringify(body)})
 const id=r.headers.get('x-restli-id')
 if(!r.ok||!id)throw Error('Échec LinkedIn')
 return id
}
