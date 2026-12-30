import {getSessionProfile, requireAdmin} from '@/lib/auth'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
import {getPostEngagements} from '@/lib/metrics'
export const dynamic='force-dynamic'
export async function GET(req:Request){
 requireAdmin(await getSessionProfile())
 const q=new URL(req.url).searchParams
 const tenant=q.get('tenant')
 const from=new Date(q.get('from')||''),to=new Date(q.get('to')||'')
 const span=to.valueOf()-from.valueOf()
 if(!tenant||!(span>0&&span<=93*86400000))return new Response(null,{status:400})
 const db=createSupabaseServiceClient()
 const {data:client}=await db.from('tenants').select('id').eq('id',tenant).eq('is_active',true).eq('is_demo',false).single()
 if(!client)return new Response(null,{status:404})
 const rows=[]
 for(let i=0;i<10000;i+=500){
  const {data,error}=await db.from('social_posts').select('id,posted_at,platform,caption,metrics').eq('tenant_id',tenant)
    .gte('posted_at',from.toISOString()).lt('posted_at',to.toISOString()).order('posted_at',{ascending:false}).order('id').range(i,i+499)
  if(error)return new Response(null,{status:503})
  for(const p of data)rows.push({date:p.posted_at,platform:p.platform,title:p.caption||'Sans légende',
    impressions:p.metrics?.impressions??p.metrics?.impression_count??null,views:p.metrics?.views??p.metrics?.view_count??p.metrics?.media_views??null,engagements:p.metrics&&["engagements","likes","like_count","comments","comment_count","shares","share_count","saves"].some(k=>p.metrics[k]!=null)?getPostEngagements(p.metrics):null})
  if(data.length<500)return Response.json(rows,{headers:{'Cache-Control':'private, no-store'}})
 }
 return new Response(null,{status:413})
}
