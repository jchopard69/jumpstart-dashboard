import {CHUNK,readVideo,rangeFor,partName} from '@/lib/planning/parts'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
export const dynamic='force-dynamic'
export const maxDuration=240
async function serve(req:Request){
 let file
 try{file=readVideo(req.url)}catch{return new Response(null,{status:403})}
 const {size,key}=file
 const requested=req.headers.get('range')
 const range=rangeFor(requested,size)
 if(!range)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
 const [first,last]=range
 const headers=new Headers({'Content-Type':'video/mp4','Content-Length':String(last-first+1),'Accept-Ranges':'bytes','Cache-Control':'private, no-store, no-transform','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})
 if(requested)headers.set('Content-Range','bytes '+first+'-'+last+'/'+size)
 const opts={status:requested?206:200,headers}
 if(req.method==='HEAD')return new Response(null,opts)
 const bucket=createSupabaseServiceClient().storage.from('jumpstart-planning')
 let cursor=first
 const body=new ReadableStream<Uint8Array>({
  async pull(controller){
   const part=Math.floor(cursor/CHUNK)
   const {data,error}=await bucket.download(key+'/'+partName(part))
   if(error||!data||data.size!==Math.min(CHUNK,size-part*CHUNK))throw Error('Fragment indisponible')
   const end=Math.min(last+1,(part+1)*CHUNK)
   controller.enqueue(new Uint8Array(await data.slice(cursor%CHUNK,end-part*CHUNK).arrayBuffer()))
   cursor=end
   if(cursor>last)controller.close()
  }
 })
 return new Response(body,opts)
}
export const GET=serve
export const HEAD=serve
