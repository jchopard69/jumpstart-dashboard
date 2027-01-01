import {encryptToken,decryptToken} from '@/lib/crypto'
import {endpoint,readVideo,CHUNK,partName} from '@/lib/planning/parts'
import {facebookStep,linkedinStep} from '@/lib/planning/video'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
import {publishingToken} from '@/lib/planning/access'
import {getLinkedInVersion} from '@/lib/social-platforms/linkedin/config'
import {META_CONFIG} from '@/lib/social-platforms/meta/config'
import {publish,publishText,reelStep,type Target} from '@/lib/planning/core'
export const maxDuration=60
export async function POST(req:Request){
 if(process.env.VERCEL_ENV!=='production'||process.env.PLANNING_LIVE==='false')return new Response(null,{status:403})
 const ticket=req.headers.get('authorization')?.match(/^Bearer ([0-9a-f-]{36})$/)?.[1]
 if(!ticket)return new Response(null,{status:403})
 const db=createSupabaseServiceClient()
 const {data:valid}=await db.from('js_dispatch_ticket').delete().eq('ticket',ticket).gt('created_at',new Date(Date.now()-90000).toISOString()).select('ticket').maybeSingle()
 if(!valid)return new Response(null,{status:403})
 const now=new Date().toISOString()
 // A stopped worker may have submitted a post. Never retry that post automatically.
 await db.from('js_planning').update({state:'attention',changed:now}).eq('state','running').lt('changed',new Date(Date.now()-180000).toISOString())
 const due=await db.from('js_planning').select('*').in('state',['scheduled','processing']).lte('due',now).order('due').limit(4)
 if(due.error) return new Response(null,{status:503})
 await Promise.all(due.data.map(async p=>{
  const claim=await db.from('js_planning').update({state:'running',rev:p.rev+1,changed:now}).eq('id',p.id).eq('state',p.state).eq('rev',p.rev).select('id').maybeSingle()
  if(claim.error) throw claim.error
  if(!claim.data) return
  const targets=await Promise.all((p.targets as Target[]).map(async t=>{
   if(t.result)return t
   if(p.kind==='reel'&&!['facebook','instagram','linkedin'].includes(t.platform))return {...t,result:'Vidéo à publier manuellement'}
   if(Date.now()-Date.parse(p.due)>(t.container||t.transfer?1800000:300000)) return {...t,result:'Délai dépassé'}
   if(!['instagram','facebook','twitter','linkedin'].includes(t.platform)||(t.platform==='twitter'&&p.media)) return {...t,result:'Publication manuelle'}
   try{
    const {data:a}=await db.from('social_accounts').select('id,account_name,external_account_id,platform,tenants!inner(is_active,is_demo)').eq('id',t.id).eq('tenant_id',p.tenant_id).eq('tenants.is_active',true).eq('tenants.is_demo',false).single()
    if(!a||a.external_account_id!==t.external||a.platform!==t.platform) throw Error()
    const token=await publishingToken(a.id,p.tenant_id,t.platform,t.external)
    if(p.kind==='reel'&&t.platform==='facebook')return await facebookStep(t,p.media,t.text||p.caption,token,META_CONFIG.apiVersion)
    if(t.platform==='linkedin'&&p.media){
     const version=getLinkedInVersion()
     let file
     if(p.kind==='reel'&&!t.container&&p.media.startsWith(endpoint+'?')){
      const {key,size}=readVideo(p.media)
      const secret=process.env.ENCRYPTION_SECRET
      if(!secret||!key.startsWith(p.tenant_id+'/'))throw Error()
      const bucket=db.storage.from('jumpstart-planning')
      file={size,seal:(s:string)=>encryptToken(s,secret),resume:t.transfer?decryptToken(t.transfer,secret):undefined,
       async read(first:number,last:number){
        const result=new Uint8Array(last-first+1)
        for(let i=Math.floor(first/CHUNK);i<=Math.floor(last/CHUNK);i++){
         const {data,error}=await bucket.download(key+'/'+partName(i))
         if(error||!data||data.size!==Math.min(CHUNK,size-i*CHUNK))throw Error()
         const offset=Math.max(0,first-i*CHUNK)
         result.set(new Uint8Array(await data.slice(offset,last+1-i*CHUNK).arrayBuffer()),Math.max(0,i*CHUNK-first))
        }
        return result
       }}
     }
     return await linkedinStep(t,p.media,p.kind==='reel',token,version,urn=>publishText('linkedin',t.external,t.text||p.caption,token,version,fetch,urn),fetch,file)
    }
    if(['twitter','linkedin'].includes(t.platform)){
     const postId=await publishText(t.platform,t.external,t.text||p.caption,token,getLinkedInVersion())
     return {...t,result:'Publié · '+postId}
    }
    if(p.kind==='reel')return await reelStep(t,p.media,t.text||p.caption,token,META_CONFIG.apiVersion)
    const id=await publish(a,t.text||p.caption,p.media,token,META_CONFIG.apiVersion)
    return {...t,result:'Publié · '+id}
   }catch{return {...t,transfer:undefined,result:'À vérifier sur le réseau avant toute reprise'}}
  }))
  const state=targets.some(t=>!t.result)?'processing':targets.every(t=>t.result?.startsWith('Publié'))?'done':'attention'
  const finish=await db.from('js_planning').update({targets,state,changed:new Date().toISOString()}).eq('id',p.id).eq('state','running').select('id').single()
  if(finish.error) throw finish.error
 }))
 return Response.json({examined:due.data.length})
}
