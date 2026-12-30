import json,pathlib as p
html=p.Path('planning-kit/ui.html').read_text().replace('const demo=true;', 'const demo=false;')
p.Path('app/admin/planning/route.ts').write_text("""import {getSessionProfile,requireAdmin} from '@/lib/auth'
export const dynamic='force-dynamic'
export async function GET(){
 requireAdmin(await getSessionProfile())
 return new Response(page,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Frame-Options':'DENY'}})
}
const page="""+json.dumps(html,ensure_ascii=False)+'\n')
