import {endpoint,readVideo} from '@/lib/planning/parts'
import {getSessionProfile, requireAdmin} from '@/lib/auth'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
import {normalize,type Input} from '@/lib/planning/core'
import {permissions} from '@/lib/planning/access'
const live=process.env.VERCEL_ENV==='production'&&process.env.PLANNING_LIVE!=='false'
export const dynamic='force-dynamic'
const fail=(error:string,status=400)=>Response.json({error},{status})
async function catalog(){
 const db=createSupabaseServiceClient()
 const clients=await db.from('tenants').select('id,name').eq('is_active',true).eq('is_demo',false).order('name')
 if(clients.error) throw clients.error
 const accounts=await db.from('social_accounts').select('id,tenant_id,account_name,platform,external_account_id').in('tenant_id',clients.data.map(c=>c.id))
 if(accounts.error) throw accounts.error
 const grants=await db.from('js_publish_access').select('account_id,tenant_id,external_id,platform,permission')
 if(grants.error)throw grants.error
 return {db,clients:clients.data,accounts:accounts.data.map(a=>({...a,auto:grants.data.some(g=>g.account_id===a.id&&g.tenant_id===a.tenant_id&&g.external_id===a.external_account_id&&g.platform===a.platform&&g.permission===permissions[a.platform])}))}
}
export async function GET(){
 requireAdmin(await getSessionProfile())
 const {db,clients,accounts}=await catalog()
 const posts=await db.from('js_planning').select('*').order('changed',{ascending:false}).limit(500)
 if(posts.error) return fail('Planning indisponible',503)
 return Response.json({clients,accounts,posts:posts.data.map(x=>({...x,targets:x.targets.map((t:Record<string,unknown>)=>({...t,transfer:undefined}))})),live},{headers:{'Cache-Control':'private, no-store'}})
}
export async function POST(req:Request){
 const user=await getSessionProfile()
 requireAdmin(user)
 if(req.headers.get('x-planning')!=='1'||req.headers.get('origin')!==new URL(req.url).origin) return fail('Origine refusée',403)
 const p:Input=await req.json()
 const {db,accounts}=await catalog()
 if(p.state==='scheduled'){
  if(!live)return fail('Programmation désactivée sur cet environnement.')
  if(!Array.isArray(p.targets)||p.targets.some(t=>!accounts.some(a=>a.id===t.id&&a.tenant_id===p.tenant_id&&a.auto&&(!p.media||['instagram','facebook','linkedin'].includes(a.platform)))))return fail('Vérifie les autorisations et le format pour chaque destination. Enregistre un brouillon pour les destinations manuelles.')
 }
 const edit={editor:user.id,changed:new Date().toISOString()}
 let fields
 try{
  if(p.state!=='cancelled'&&p.media?.startsWith(endpoint+'?')){
   const file=readVideo(p.media)
   if(p.kind!=='reel'||!file.key.startsWith(p.tenant_id+'/')||(p.state==='scheduled'&&file.expires<=Date.parse(p.due)+3600000))return fail('Vidéo expirée ou associée à un autre client.')
  }
  fields=p.state==='cancelled'&&p.rev?{state:'cancelled'}:normalize(p,accounts.filter(a=>a.tenant_id===p.tenant_id),[...(process.env.PLANNING_MEDIA_HOSTS||'').split(','),'mvcuurnhfijxaytydbuo.supabase.co','jumpstartstudio.fr','www.jumpstartstudio.fr','cdn.prod.website-files.com'])
 }catch(e){return fail(e instanceof Error?e.message:'Entrée invalide')}
 const table=db.from('js_planning')
 const q=p.rev?table.update({...fields,...edit,rev:p.rev+1}).eq('id',p.id).eq('tenant_id',p.tenant_id).eq('rev',p.rev).in('state',['draft','review','scheduled']):
 table.insert({...fields,...edit,id:p.id,tenant_id:p.tenant_id})
 const saved=await q.select().single()
 return saved.error?fail('Conflit ou enregistrement impossible. Actualise le planning.',409):Response.json(saved.data)
}
