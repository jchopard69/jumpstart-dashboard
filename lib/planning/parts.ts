import {createHmac,timingSafeEqual} from 'node:crypto'
export const CHUNK=8*1024*1024,MAX=500*1024*1024
export const endpoint='https://dashboard.jumpstartstudio.fr/api/planning/media/stream'
export function signVideo(key:string,size:number){
 const payload=[key,size,Date.now()+90*86400000].join(':')
 return endpoint+'?v='+encodeURIComponent(payload+'.'+mac(payload))
}
function mac(payload:string){
 const key=process.env.ENCRYPTION_SECRET
 if(!key)throw Error('Signature indisponible')
 return createHmac('sha256',key).update('jumpstart-video-v1:'+payload).digest('hex')
}
export function readVideo(raw:string){
 const u=new URL(raw)
 const [payload,hash,extra]=(u.searchParams.get('v')||'').split('.')
 if(u.origin+u.pathname!==endpoint||u.username||u.password||extra!==undefined||!/^[a-f0-9]{64}$/.test(hash||'')||!timingSafeEqual(Buffer.from(hash),Buffer.from(mac(payload))))throw Error('Lien vidéo incorrect')
 const [key,n,expires]=payload.split(':')
 const size=Number(n)
 if(!/^[a-f0-9-]{36}\/video\/[a-f0-9-]{36}$/.test(key)||!Number.isSafeInteger(size)||size<=0||size>MAX||!(Number(expires)>Date.now()))throw Error('Lien vidéo expiré')
 return {key,size,expires:Number(expires)}
}
export function rangeFor(raw:string|null,size:number){
 if(!raw)return [0,size-1]
 const m=/^bytes=(\d*)-(\d*)$/.exec(raw)
 if(!m||(!m[1]&&!m[2]))return null
 const first=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]))
 const last=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1
 return first>last||first>=size?null:[first,last]
}
export function partName(i:number){return String(i).padStart(3,'0')+'.mp4'}
