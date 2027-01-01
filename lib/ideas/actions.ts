'use server'
import {getSessionProfile,getUserTenants} from '@/lib/auth'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
import {canSubmit,validMessage,validReply,uuid} from './rules'
import {revalidatePath} from 'next/cache'

function refresh(){
  revalidatePath('/client/idees')
  revalidatePath('/client/dashboard')
  revalidatePath('/admin','layout')
  return ''
}
export async function propose(tenant:string,source:string,message:string,key:string){
  const profile=await getSessionProfile()
  if(!canSubmit(profile.role,tenant,await getUserTenants(profile.id)) || !validMessage(message) || !uuid(key))
    return 'Vérifiez votre espace et votre message.'
  const db=createSupabaseServiceClient()
  if(source){
    if(!uuid(source))return 'Publication inconnue.'
    const {data}=await db.from('social_posts').select('id').eq('tenant_id',tenant).eq('id',source).maybeSingle()
    if(!data)return 'Cette publication n’est plus disponible.'
  }
  const {error}=await db.from('js_editorial_ideas').insert({id:key,tenant_id:tenant,source_id:source||null,author:profile.id,message:message.trim()})
  if(error)return 'Envoi non confirmé. Vérifiez le suivi avant de réessayer.'
  return refresh()
}
export async function answer(id:string,revision:number,status:string,reply:string){
  const profile=await getSessionProfile()
  if(!uuid(id)||!validReply(profile.role,status,reply,revision))return 'Vérifiez le statut et la réponse.'
  const db=createSupabaseServiceClient()
  const {data,error}=await db.from('js_editorial_ideas').update({
    status,reply:reply.trim(),responder:profile.id,revision:revision+1,updated_at:new Date().toISOString()
  }).eq('id',id).eq('revision',revision).select('id').maybeSingle()
  if(error||!data)return 'Réponse non enregistrée. Actualisez pour vérifier la dernière version.'
  return refresh()
}
