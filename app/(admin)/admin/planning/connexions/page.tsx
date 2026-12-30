import {getSessionProfile,requireAdmin} from '@/lib/auth'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
export const dynamic='force-dynamic'
export default async function Connexions(){
 requireAdmin(await getSessionProfile())
 const db=createSupabaseServiceClient()
 const clients=await db.from('tenants').select('id,name').eq('is_active',true).eq('is_demo',false).order('name')
 if(clients.error)throw Error('Clients indisponibles')
 const accounts=await db.from('social_accounts').select('id,tenant_id,platform,account_name,external_account_id,auth_status,last_sync_at').in('tenant_id',clients.data.map(c=>c.id))
 const grants=await db.from('js_publish_access').select('account_id,tenant_id,platform,external_id,permission')
 if(accounts.error||grants.error)throw Error('Connexions indisponibles')
 return <main className="space-y-6"><h1 className="text-2xl font-bold">Connexions des réseaux</h1>
 <p>Les accès aux statistiques et à la publication sont distincts. La date correspond à la dernière synchronisation.</p>
 {clients.data.map(c=><section key={c.id} className="rounded-xl border p-5 space-y-3">
 <h2 className="font-bold">{c.name}</h2>
 {accounts.data.filter(a=>a.tenant_id===c.id).map(a=>{
 const grant=grants.data.find(g=>g.account_id===a.id&&g.platform===a.platform&&g.tenant_id===c.id&&g.external_id===a.external_account_id)
 return <div key={a.id} className="grid gap-2 sm:grid-cols-3 border-t pt-2">
 <strong>{a.platform} · {a.account_name}</strong>
 <span>Statistiques {a.auth_status==='active'?'actives':'à vérifier'} · {a.last_sync_at?new Date(a.last_sync_at).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'}):'jamais'}</span>
 <span>{grant?'Permission enregistrée · '+grant.permission:'Publication non autorisée'}</span></div>})}
 <a className="block underline" href={'/admin/clients/'+c.id}>Gérer les connexions de ce client</a></section>)}
 <a className="block underline" href="/admin/reports">Rapports mensuels</a></main>
}
