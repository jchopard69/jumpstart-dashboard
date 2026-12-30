import {getSessionProfile,requireAdmin} from '@/lib/auth'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
export async function POST(req:Request){
 requireAdmin(await getSessionProfile())
 if(req.headers.get('x-planning')!=='1'||req.headers.get('origin')!==new URL(req.url).origin)return new Response(null,{status:403})
 const {tenant,mime,phase,path}=await req.json()
 const db=createSupabaseServiceClient()
 const {data:client}=await db.from('tenants').select('id').eq('id',tenant).eq('is_active',true).eq('is_demo',false).single()
 if(!client||!['image/jpeg','video/mp4'].includes(mime))return new Response(null,{status:400})
 const bucket='jumpstart-planning'
 const storage=db.storage.from(bucket)
 const prefix=client.id+'/'
 if(phase==='read'){
  if(typeof path!=='string'||!path.startsWith(prefix)||!/^[-a-f0-9]{36}\.(mp4|jpg)$/.test(path.slice(prefix.length)))return new Response(null,{status:400})
  const {data,error}=await storage.createSignedUrl(path,90*86400)
  if(error)return new Response(null,{status:503})
  return Response.json({url:data.signedUrl})
 }
 const {data:existing}=await db.storage.getBucket(bucket)
 if(!existing){
  const created=await db.storage.createBucket(bucket,{public:false,allowedMimeTypes:['image/jpeg','video/mp4']})
  if(created.error)return new Response(null,{status:503})
 }else if(existing.public)return new Response(null,{status:403})
 const file=prefix+crypto.randomUUID()+(mime==='video/mp4'?'.mp4':'.jpg')
 const {data,error}=await storage.createSignedUploadUrl(file)
 if(error)return new Response(null,{status:503})
 return Response.json({path:file,url:data.signedUrl})
}
