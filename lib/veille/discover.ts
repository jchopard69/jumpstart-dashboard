import type {createSupabaseServiceClient} from '@/lib/supabase/server'
import {handles} from './sectors'

// Rotate public profiles found by topical searches. Keep the existing sample independent.
export async function discover(db:ReturnType<typeof createSupabaseServiceClient>){
 const {data,error}=await db.from('js_watch_sources').select('handle,sector')
   .gt('found_at',new Date(Date.now()-21*86400000).toISOString()).order('found_at',{ascending:false}).limit(150)
 if(error)throw error
 const selected=new Map<string,number>()
 const used=Array(10).fill(0)
 for(const r of data){
   if(handles.includes(r.handle)||used[r.sector]>=7)continue
   selected.set(r.handle,r.sector)
   used[r.sector]++
 }
 return selected
}
