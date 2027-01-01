import {META_CONFIG} from '@/lib/social-platforms/meta/config'
import type {createSupabaseServiceClient} from '@/lib/supabase/server'
import {topics,relevant} from './topics'

export async function discover(db:ReturnType<typeof createSupabaseServiceClient>,user:string,token:string){
 const start=Date.now()
 const queue=topics.flatMap((tags,sector)=>tags.map(tag=>({tag,sector})))
 let stopped=false,saved=0
 async function graph(path:string,args:Record<string,string>){
   const url=new URL(META_CONFIG.graphUrl+'/'+path)
   url.search=new URLSearchParams({...args,user_id:user}).toString()
   const r=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)})
   const body=await r.json()
   const code=Number(body.error?.code)
   if([4,10,17,32,190,200,613].includes(code)||r.status===429)stopped=true
   return {data:body.data,code:code||r.status}
 }
 async function collect(tag:string,sector:number){
   const channel='topic.'+tag
   const stamp=new Date().toISOString()
   let status='indisponible'
   try{
     const search=await graph('ig_hashtag_search',{q:tag})
     const id=search.data?.[0]?.id
     if(!id||!/^\d+$/.test(id)){status='recherche '+search.code;return}
     const top=await graph(id+'/top_media',{fields:'caption,permalink,media_type,timestamp,like_count,comments_count',limit:'25'})
     if(!Array.isArray(top.data)){status='publications '+top.code;return}
     const rows=[]
     for(const p of top.data){
       const post_id=String(p.permalink).match(/^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/([\w-]{5,30})\/?(?:\?.*)?$/)?.[1]
       const title=String(p.caption||'').trim()
       if(!post_id||!title||!relevant(sector,title)||!(Date.parse(p.timestamp)>start-14*86400000&&Date.parse(p.timestamp)<=Date.now()))continue
       if(!Number.isSafeInteger(p.like_count)||!Number.isSafeInteger(p.comments_count)||p.like_count<0||p.comments_count<0)continue
       if(!title.toLowerCase().includes('#'+tag)||title.split('#').length>19)continue
       rows.push({network:'instagram',post_id,sector,handle:channel,title:Array.from(title).slice(0,200).join(''),kind:p.permalink.includes('/reel/')?'Reel':p.media_type==='CAROUSEL_ALBUM'?'Carrousel':p.media_type==='VIDEO'?'Vidéo':'Image',score:p.like_count+p.comments_count,published:p.timestamp,observed:stamp})
     }
     if(rows.length){
       const {error,data}=await db.from('js_watch_public').upsert(rows,{onConflict:'network,post_id',ignoreDuplicates:true}).select('post_id')
       if(error){status='stockage';return}
       saved+=data.length
     }
     status='ok'
   }catch{}finally{
     await db.from('js_watch_feeds').upsert({channel,status,attempted:stamp,...(status==='ok'?{collected:stamp}:{})})
   }
 }
 const first=queue.shift()!
 await collect(first.tag,first.sector)
 await Promise.all(Array.from({length:5},async()=>{while(queue.length&&!stopped&&Date.now()-start<42000){
   const item=queue.shift()
   if(item)await collect(item.tag,item.sector)
 }}))
 return Response.json({saved,remaining:queue.length})
}
