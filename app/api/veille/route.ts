import {relevant} from '@/lib/veille/topics'
import {discover} from '@/lib/veille/discover'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
import {META_CONFIG} from '@/lib/social-platforms/meta/config'
import {decryptToken} from '@/lib/crypto'
import {handles} from '@/lib/veille/sectors'
export const maxDuration=60
export async function POST(req:Request){
  const ticket=req.headers.get('authorization')?.match(/^Bearer ([0-9a-f-]{36})$/)?.[1]
  if(!ticket||process.env.VERCEL_ENV!=='production')return new Response(null,{status:403})
  const db=createSupabaseServiceClient()
  const {data:ok}=await db.from('js_watch_ticket').delete().eq('ticket',ticket).gt('created_at',new Date(Date.now()-120000).toISOString()).select('ticket,topics').maybeSingle()
  if(!ok)return new Response(null,{status:403})
  const {data:agency}=await db.from('tenants').select('id').eq('slug','jumpstart-studio').eq('is_active',true).single()
  if(!agency)return new Response(null,{status:503})
  const {data:ig}=await db.from('social_accounts').select('external_account_id,token_encrypted').eq('tenant_id',agency.id).eq('platform','instagram').eq('account_name','jumpstart.studio').eq('auth_status','active').single()
  if(!ig?.token_encrypted||!process.env.ENCRYPTION_SECRET)return new Response(null,{status:503})
  const token=decryptToken(ig.token_encrypted,process.env.ENCRYPTION_SECRET)
  const sources=ok.topics?await discover(db):new Map<string,number>()
  const queue=ok.topics?Array.from(sources.keys()):handles.slice()
  let saved=0,stopped=false
  const started=Date.now()
  async function read(handle:string){
    const stamp=new Date().toISOString()
    let status='indisponible'
    try{
      const url=new URL(META_CONFIG.graphUrl+'/'+ig!.external_account_id)
      url.searchParams.set('fields','business_discovery.username('+handle+'){username,media.limit(18){caption,permalink,media_type,timestamp,like_count,comments_count}}')
      const r=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)})
      const json=await r.json()
      const feed=json.business_discovery
      if(!r.ok||feed?.username?.toLowerCase()!==handle){
        const code=Number(json.error?.code)
        if([4,17,32,190,613].includes(code)||r.status===429)stopped=true
        status='Meta '+(code||r.status)
        return
      }
      const {data:old,error}=await db.from('js_watch_public').select('post_id,score,observed').eq('network','instagram').eq('handle',handle)
      if(error)return
      const rows=[]
      for(const p of feed.media?.data||[]){
        const id=String(p.permalink).match(/^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/([\w-]{5,30})\/?(?:\?.*)?$/)?.[1]
        if(!id||!(Date.parse(p.timestamp)>started-60*86400000))continue
        const sector=sources.get(handle)
        if(sector!==undefined&&(!p.caption||!relevant(sector,String(p.caption))||Date.parse(p.timestamp)<started-30*86400000))continue
        const before=old?.find(x=>x.post_id===id)
        rows.push({...(sector!==undefined?{sector}:{}),network:'instagram',post_id:id,handle,title:Array.from(String(p.caption||'').trim()).slice(0,170).join(''),
          kind:p.permalink.includes('/reel/')?'Reel':p.media_type==='CAROUSEL_ALBUM'?'Carrousel':p.media_type==='VIDEO'?'Vidéo':'Image',
          score:Number.isSafeInteger(p.like_count)&&Number.isSafeInteger(p.comments_count)?p.like_count+p.comments_count:null,
          prior_score:before?.score??null,prior_at:before?.observed??null,observed:stamp,published:p.timestamp})
      }
      if(rows.length){
        const write=await db.from('js_watch_public').upsert(rows,{onConflict:'network,post_id'})
        if(write.error){status='stockage';return}
        saved+=rows.length
      }
      status='ok'
    }catch{}finally{
      await db.from('js_watch_feeds').upsert({channel:'ig:'+handle,status,attempted:stamp,...(status==='ok'?{collected:stamp}:{})})
    }
  }
  await Promise.all(Array.from({length:5},async()=>{while(queue.length&&!stopped&&Date.now()-started<45000){const h=queue.shift();if(h)await read(h)}}))
  return Response.json({saved,remaining:queue.length})
}
