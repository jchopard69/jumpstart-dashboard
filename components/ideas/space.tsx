import {getSessionProfile,getUserTenants,requireAdmin,resolveActiveTenantId} from '@/lib/auth'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
import {normalizeReviewPost} from '@/lib/monthly-review'
import {canSubmit,uuid} from '@/lib/ideas/rules'
import {notFound} from 'next/navigation'
import {Board,type Idea} from './board'
import './space.css'

const fields='id,platform,caption,posted_at,media_type,thumbnail_url,media_url,url,metrics,tenant_id'
export async function IdeaSpace({inspiration="",admin=false,tenantId,source='',page='1'}:{inspiration?:string;admin?:boolean;tenantId?:string;source?:string;page?:string}){
  const profile=await getSessionProfile()
  let client='',name=''
  const preview=!admin && profile.role==='agency_admin'
  if(admin) requireAdmin(profile)
  else if(preview){
    if(!tenantId||!uuid(tenantId))notFound()
    const {data:workspace}=await createSupabaseServiceClient().from('tenants').select('name').eq('id',tenantId).eq('is_active',true).eq('is_demo',false).maybeSingle()
    if(!workspace)notFound()
    name=workspace.name
    client=tenantId
  }
  else {
    const tenants=await getUserTenants(profile.id)
    client=(await resolveActiveTenantId(profile,tenantId))||''
    if(!canSubmit(profile.role,client,tenants))notFound()
    name=tenants.find(t=>t.id===client)!.name
  }
  const db=createSupabaseServiceClient()
  const n=/^[1-9]\d{0,3}$/.test(page)?Number(page):1
  let query=db.from('js_editorial_ideas').select('id,message,reply,status,revision,created_at,updated_at,source_id,tenant_id,tenants(name)',{count:'exact'})
  if(!admin)query=query.eq('tenant_id',client)
  const {data,error,count}=await query.order('updated_at',{ascending:false}).range((n-1)*50,n*50-1)
  if(error)throw new Error('Suivi indisponible')
  const ids=(data??[]).map(i=>i.source_id).filter(Boolean)
  if(!admin&&uuid(source))ids.push(source)
  let refs=db.from('social_posts').select(fields).in('id',ids)
  if(!admin)refs=refs.eq('tenant_id',client)
  const [linked,recent]=await Promise.all([
    ids.length?refs:{data:[],error:null},
    admin?{data:[],error:null}:db.from('social_posts').select(fields).eq('tenant_id',client)
     .gte('posted_at',new Date(Date.now()-30*86400000).toISOString()).order('posted_at',{ascending:false}).limit(150)
  ])
  if(linked.error||recent.error)throw new Error('Publications indisponibles')
  const getPost=(id:string,t:string)=>linked.data?.find(p=>p.id===id&&p.tenant_id===t)
  const ideas:Idea[]=(data||[]).map(row=>{
    const ref=getPost(row.source_id,row.tenant_id)
    return {id:row.id,message:row.message,status:row.status,reply:row.reply,revision:row.revision,
      created:row.created_at,updated:row.updated_at,client:([row.tenants].flat()[0]?.name||name),post:ref?normalizeReviewPost(ref):null}
  })
  const posts=(recent.data||[]).map(normalizeReviewPost).sort((a,b)=>(b.engagements??-1)-(a.engagements??-1))
  const initial=getPost(source,client)
  if(initial&&!posts.some(p=>p.id===source))posts.unshift(normalizeReviewPost(initial))
  const path=admin?'/admin/idees?':'/client/idees?tenantId='+client+'&'
  return <section className="jsIdeas">
    <Board inspiration={inspiration} preview={preview} key={client+source+n} tenant={client} name={name} posts={posts} source={source} ideas={ideas} admin={admin}/>
    <nav aria-label="Pages du suivi">{n>1&&<a href={path+'page='+(n-1)}>← Précédent</a>} {(count||0)>n*50&&<a href={path+'page='+(n+1)}>Suivant →</a>}</nav>
  </section>
}
