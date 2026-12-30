import {createSupabaseServiceClient} from '@/lib/supabase/server'
import {encryptToken,decryptToken} from '@/lib/crypto'
import type {SocialAccount} from '@/lib/social-platforms/core/types'
import {refreshTwitterToken,refreshLinkedInToken} from '@/lib/social-platforms/core/token-manager'
export const permissions:Record<string,string>={twitter:'tweet.write',linkedin:'w_organization_social',facebook:'pages_manage_posts',instagram:'instagram_content_publish'}
function key(){
 const value=process.env.ENCRYPTION_SECRET
 if(!value)throw Error('Chiffrement indisponible')
 return value
}
async function account(id:string,tenant:string){
 const {data}=await createSupabaseServiceClient().from('social_accounts').select('id,tenant_id,external_account_id,platform').eq('id',id).eq('tenant_id',tenant).single()
 if(!data||!permissions[data.platform])throw Error('Compte indisponible')
 return data
}
export async function planningAuth(id:string|null,tenant:string,provider:string,state:string,url:string){
 if(!id)return {state,url}
 const a=await account(id,tenant)
 if(provider!==(['facebook','instagram'].includes(a.platform)?'meta':a.platform))throw Error('Réseau incorrect')
 const auth=new URL(url)
 const next=Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(state,'base64url').toString()),publish:id})).toString('base64url')
 auth.searchParams.set('state',next)
 auth.searchParams.set('scope',[auth.searchParams.get('scope'),permissions[a.platform]].join(provider==='meta'?',':' '))
 return {url:auth.toString(),state:next}
}
export async function finishPlanning(state:string,tenant:string,accounts:SocialAccount[]){
 const {publish}=JSON.parse(Buffer.from(state,'base64url').toString())
 if(!publish)return null
 const a=await account(publish,tenant)
 const match=accounts.find(x=>x.platform===a.platform&&x.platformUserId===a.external_account_id)
 const permission=permissions[a.platform]
 const back='/admin/planning?tenant='+encodeURIComponent(tenant)+'&access='
 if(!match?.scopes?.includes(permission))return back+'refused'
 const {error}=await createSupabaseServiceClient().from('js_publish_access').upsert({
   account_id:a.id,tenant_id:tenant,external_id:a.external_account_id,platform:a.platform,permission,
   token_encrypted:encryptToken(match.accessToken,key()),refresh_encrypted:match.refreshToken?encryptToken(match.refreshToken,key()):null,
   expires_at:match.tokenExpiresAt?.toISOString()||null,granted_at:new Date().toISOString()
 })
 return back+(error?'error':'ok')
}
export async function publishingToken(id:string,tenant:string,platform:string,external:string){
 const db=createSupabaseServiceClient()
 const {data:g}=await db.from('js_publish_access').select('*').eq('account_id',id).eq('tenant_id',tenant).eq('platform',platform).eq('external_id',external).eq('permission',permissions[platform]).single()
 if(!g)throw Error('Autorisation absente')
 if(!g.expires_at||Date.parse(g.expires_at)>Date.now()+60000)return decryptToken(g.token_encrypted,key())
 if(!g.refresh_encrypted||!['twitter','linkedin'].includes(platform))throw Error('Autorisation expirée')
 const refreshed=await (platform==='twitter'?refreshTwitterToken:refreshLinkedInToken)(decryptToken(g.refresh_encrypted,key()))
 const {error}=await db.from('js_publish_access').update({token_encrypted:encryptToken(refreshed.accessToken,key()),refresh_encrypted:refreshed.refreshToken?encryptToken(refreshed.refreshToken,key()):g.refresh_encrypted,expires_at:refreshed.expiresAt?.toISOString()}).eq('account_id',id).eq('granted_at',g.granted_at).select('account_id').single()
 if(error)throw Error('Renouvellement à vérifier')
 return refreshed.accessToken
}
