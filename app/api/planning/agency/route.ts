import {NextResponse} from 'next/server'
import {getSessionProfile,requireAdmin} from '@/lib/auth'
import {createSupabaseServiceClient} from '@/lib/supabase/server'
import {generateOAuthState,generateMetaAuthUrl} from '@/lib/social-platforms/meta/auth'
import {fetchLinkedInOrganizations} from '@/lib/social-platforms/linkedin/auth'
import {setOAuthCookies} from '@/lib/social-platforms/core/oauth-cookies'
import {grantAgency,permissions} from '@/lib/planning/access'
import {decryptToken} from '@/lib/crypto'

export async function POST(request:Request){
 requireAdmin(await getSessionProfile())
 if(process.env.VERCEL_ENV!=='production'||request.headers.get('origin')!==new URL(request.url).origin)return new Response(null,{status:403})
 const form=await request.formData()
 const provider=form.get('provider')
 const db=createSupabaseServiceClient()
 const {data:studio}=await db.from('tenants').select('id').eq('name','JumpStart Studio').eq('is_demo',false).eq('is_active',true).single()
 if(!studio)return new Response(null,{status:403})
 if(provider==='meta'){
  const initial=generateOAuthState(studio.id)
  const state=Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(initial,'base64url').toString()),agency:'meta'})).toString('base64url')
  const url=new URL(generateMetaAuthUrl(studio.id,state))
  url.searchParams.set('scope',[url.searchParams.get('scope'),permissions.facebook,permissions.instagram].join(','))
  const res=NextResponse.redirect(url,303)
  setOAuthCookies(res,'meta',state)
  return res
 }
 if(provider!=='linkedin')return new Response(null,{status:400})
 const redirect=(status:string)=>NextResponse.redirect(new URL('/admin/planning?access='+status,request.url),303)
 try{
  const {data:g}=await db.from('js_publish_access').select('*').eq('tenant_id',studio.id).eq('platform','linkedin').eq('external_id','19059907').eq('permission',permissions.linkedin).single()
  const key=process.env.ENCRYPTION_SECRET
  if(!g||!key||!g.expires_at||Date.parse(g.expires_at)<=Date.now()+60000)return redirect('refused')
  const accessToken=decryptToken(g.token_encrypted,key)
  const organizations=await fetchLinkedInOrganizations(accessToken)
  if(!organizations.some(org=>org.organizationId===g.external_id))return redirect('refused')
  const status=await grantAgency('linkedin',organizations.map(org=>({
   platform:'linkedin',platformUserId:org.organizationId,accountName:org.name,
   accessToken,refreshToken:g.refresh_encrypted?decryptToken(g.refresh_encrypted,key):undefined,
   tokenExpiresAt:new Date(g.expires_at),scopes:[g.permission]
  })))
  return redirect(status)
 }catch{return redirect('refused')}
}
