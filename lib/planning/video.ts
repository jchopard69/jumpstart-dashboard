import type {Target} from './core'

type Sender = typeof fetch
const MB = 1024 * 1024
const noRedirect = {redirect:'error' as const,cache:'no-store' as const}

async function checked(send:Sender,url:string,options:RequestInit){
 const r=await send(url,{...noRedirect,...options})
 if(!r.ok)throw Error('Transfert refusé')
 return r
}

// Meta downloads the signed video directly. Only the video id is persisted.
export async function facebookStep(t:Target,url:string,caption:string,token:string,version:string,send:Sender=fetch):Promise<Target>{
 if(t.platform!=='facebook'||!/^\d+$/.test(t.external)||!/^v\d+\.\d+$/.test(version))throw Error('Page invalide')
 const signal=AbortSignal.timeout(32000)
 const headers={Authorization:'Bearer '+token}
 const graph='https://graph.facebook.com/'+version+'/'
 const phase=async(fields:Record<string,string>)=>(await checked(send,graph+t.external+'/video_reels',{
  method:'POST',headers,body:new URLSearchParams(fields),signal
 })).json()
 if(t.container){
  if(!/^\d+$/.test(t.container))throw Error('Vidéo invalide')
  const {status}=await (await checked(send,graph+t.container+'?fields=status',{headers,signal})).json()
  const published=status?.publishing_phase?.status
  if(!status||[published,status.video_status,status.processing_phase?.status,status.uploading_phase?.status].some(s=>['error','failed'].includes(s)))throw Error('Reel refusé')
  if(published==='complete'||published==='published')return {...t,result:'Publié · '+t.container}
  return t
 }
 const {video_id}=await phase({upload_phase:'start'})
 if(typeof video_id!=='string'||!/^\d+$/.test(video_id))throw Error('Session invalide')
 const up=await checked(send,'https://rupload.facebook.com/video-upload/'+version+'/'+video_id,{
  method:'POST',headers:{Authorization:'OAuth '+token,file_url:url},signal
 })
 if(!(await up.json()).success)throw Error('Import Facebook refusé')
 const result=await phase({upload_phase:'finish',video_id,video_state:'PUBLISHED',description:caption})
 if(!result.success)throw Error('Finalisation refusée')
 return {...t,container:video_id}
}

async function source(send:Sender,url:string,mime:string,limit:number,signal:AbortSignal){
 const u=new URL(url)
 const hosts=['mvcuurnhfijxaytydbuo.supabase.co','jumpstartstudio.fr','www.jumpstartstudio.fr','cdn.prod.website-files.com',...(process.env.PLANNING_MEDIA_HOSTS||'').split(',')]
 if(u.protocol!=='https:'||u.port||u.username||u.password||!hosts.includes(u.hostname))throw Error('Source non autorisée')
 const r=await checked(send,url,{signal})
 const reader=r.body?.getReader()
 if(!reader)throw Error('Fichier absent')
 const type=r.headers.get('content-type')?.split(';')[0]
 if(type!==mime||Number(r.headers.get('content-length'))>limit){await reader.cancel();throw Error('Format ou taille incorrecte')}
 const chunks:Uint8Array[]=[]
 let size=0
 while(true){
  const {done,value}=await reader.read()
  if(done)break
  size+=value.byteLength
  if(size>limit){await reader.cancel();throw Error('Fichier trop lourd')}
  chunks.push(value)
 }
 if(!size)throw Error('Fichier vide')
 const bytes=new Uint8Array(size)
 let offset=0
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
 return bytes
}

// LinkedIn pre-signed upload URLs and part identifiers stay in memory.
export async function linkedinStep(t:Target,url:string,video:boolean,token:string,version:string,post:(urn:string)=>Promise<string>,send:Sender=fetch):Promise<Target>{
 if(t.platform!=='linkedin'||!/^\d+$/.test(t.external))throw Error('Organisation invalide')
 const headers={Authorization:'Bearer '+token,'LinkedIn-Version':version,'X-Restli-Protocol-Version':'2.0.0','Content-Type':'application/json'}
 const signal=AbortSignal.timeout(35000)
 const endpoint='https://api.linkedin.com/rest/'+(video?'videos':'images')
 const action=(name:string,body:object)=>checked(send,endpoint+'?action='+name,{method:'POST',headers,body:JSON.stringify(body),signal})
 const valid=(urn:string)=>typeof urn==='string'&&(video?/^urn:li:video:[\w-]+$/:/^urn:li:image:[\w-]+$/).test(urn)
 if(t.container){
  if(!valid(t.container))throw Error('Média invalide')
  const r=await checked(send,endpoint+'/'+encodeURIComponent(t.container),{headers,signal})
  const {status}=await r.json()
  if(['PROCESSING','WAITING_UPLOAD','NEW'].includes(status))return t
  if(status!=='AVAILABLE')throw Error('Média indisponible')
  return {...t,result:'Publié · '+await post(t.container)}
 }
 const owner='urn:li:organization:'+t.external
 const bytes=await source(send,url,video?'video/mp4':'image/jpeg',(video?50:5)*MB,signal)
 const cover=video&&t.cover?await source(send,t.cover,'image/jpeg',5*MB,signal):null
 const init=await action('initializeUpload',{initializeUploadRequest:video?{owner,fileSizeBytes:bytes.length,uploadCaptions:false,uploadThumbnail:!!cover}:{owner}})
 const {value}=await init.json()
 const urn=video?value.video:value.image
 if(!valid(urn))throw Error('Identifiant invalide')
 async function put(dest:string,data:Uint8Array,thumb=false){
  const u=new URL(dest)
  if(u.protocol!=='https:'||u.port||u.username||u.password||!u.hostname.endsWith('.linkedin.com'))throw Error('Destination incorrecte')
  const h:Record<string,string>={'Content-Type':'application/octet-stream'}
  if(thumb)h['media-type-family']='STILLIMAGE'
  if(!video&&u.hostname==='www.linkedin.com')h.Authorization=headers.Authorization
  return checked(send,dest,{method:'PUT',body:data.slice().buffer,headers:h,signal})
 }
 if(!video)await put(value.uploadUrl,bytes)
 else{
  const parts=value.uploadInstructions
  if(!Array.isArray(parts)||!parts.length||parts.length>64)throw Error('Découpage invalide')
  let pos=0
  for(const part of parts){
   if(part.firstByte!==pos||pos>=bytes.length||!Number.isSafeInteger(part.lastByte)||part.lastByte<pos)throw Error('Séquence invalide')
   pos=Math.min(bytes.length,part.lastByte+1)
  }
  if(pos!==bytes.length)throw Error('Transfert incomplet')
  const ids:string[]=[]
  for(let i=0;i<parts.length;i+=3){
   const batch=await Promise.all(parts.slice(i,i+3).map(async part=>{
    const r=await put(part.uploadUrl,bytes.subarray(part.firstByte,part.lastByte+1))
    const id=r.headers.get('etag')?.replace(/^"|"$/g,'')
    if(!id)throw Error('Fragment non confirmé')
    return id
   }))
   ids.push(...batch)
  }
  if(cover)await put(value.thumbnailUploadUrl,cover,true)
  await action('finalizeUpload',{finalizeUploadRequest:{video:urn,uploadToken:value.uploadToken||'',uploadedPartIds:ids}})
 }
 return {...t,container:urn}
}
