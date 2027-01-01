import {CHUNK,MAX,partName,signVideo} from '@/lib/planning/parts'
import {getSessionProfile,requireAdmin} from '@/lib/auth'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
export async function POST(req:Request){
 requireAdmin(await getSessionProfile())
 if(req.headers.get('x-planning')!=='1'||req.headers.get('origin')!==new URL(req.url).origin)return new Response(null,{status:403})
 const {tenant,mime,phase,path,size}=await req.json()
 const db=createSupabaseServiceClient()
 const {data:client}=await db.from('tenants').select('id').eq('id',tenant).eq('is_active',true).eq('is_demo',false).single()
 if(!client||!['image/jpeg','video/mp4'].includes(mime))return new Response(null,{status:400})
 const bucket='jumpstart-planning'
 const storage=db.storage.from(bucket)
 const prefix=client.id+'/'
 if(phase==='space'){
  const space=await db.rpc('js_planning_space')
  return Response.json({free:space.error?null:Number(space.data),limit:MAX})
 }
 if(phase==='parts'||phase==='complete'){
  if(mime!=='video/mp4'||!Number.isSafeInteger(size)||size<=0||size>MAX)return new Response(null,{status:400})
  const count=Math.ceil(size/CHUNK)
  if(phase==='parts'){
   const space=await db.rpc('js_planning_space')
   if(space.error||size>Number(space.data))return new Response(null,{status:507})
   const key=prefix+'video/'+crypto.randomUUID()
   const urls:string[]=[]
   for(let i=0;i<count;i+=8){
    const batch=await Promise.all(Array.from({length:Math.min(count-i,8)},(_,j)=>storage.createSignedUploadUrl(key+'/'+partName(i+j))))
    for(const result of batch){
     if(!result.data)return new Response(null,{status:503})
     urls.push(result.data.signedUrl)
    }
   }
   return Response.json({path:key,chunk:CHUNK,urls})
  }
  if(typeof path!=='string'||!path.startsWith(prefix)||!/^video\/[a-f0-9-]{36}$/.test(path.slice(prefix.length)))return new Response(null,{status:400})
  const {data:files,error}=await storage.list(path,{limit:100})
  if(error||!files)return new Response(null,{status:503})
  const complete=files.length===count&&files.every((f,i)=>f.name===partName(i)&&Number(f.metadata?.size)===Math.min(CHUNK,size-i*CHUNK))
  if(phase==='complete'&&complete)return Response.json({url:signVideo(path,size)})
  return new Response(null,{status:409})
 }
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
