export type Observation = {
  id:string; account:string; format:string; date:string; url:string|null;
  values:Record<string,number|null>
}
export const objectives=['Interactions','Vues','Impressions']
export function bands(posts:Observation[],account:string,metric:string,now:number) {
  const groups=new Map<string,Observation[]>()
  const seen=new Set<string>()
  for(const p of posts){
    const value=p.values[metric]
    if(p.account!==account||!p.format||p.format==='Autre'||!p.id||seen.has(p.id)||
       value==null||!Number.isFinite(value)||value<0||!(Date.parse(p.date)<=now-7*86400000))continue
    seen.add(p.id)
    const group=groups.get(p.format)??[]
    group.push(p)
    groups.set(p.format,group)
  }
  return Array.from(groups,([format,rows])=>{
    rows.sort((a,b)=>a.values[metric]!-b.values[metric]!)
    const n=rows.length
    const q=(f:number)=>{
      const x=(n-1)*f,i=Math.floor(x)
      const v=rows[i].values[metric]!
      return v+(x-i)*(rows[Math.ceil(x)].values[metric]!-v)
    }
    return {format,n,low:q(.25),middle:q(.5),high:q(.75),example:rows[Math.floor((n-1)/2)],eligible:n>=8}
  }).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.middle-a.middle)
}
export function scenario(group:ReturnType<typeof bands>[number],volume:number){
  if(!group.eligible||!Number.isInteger(volume)||volume<1||volume>12)return null
  return {low:Math.round(group.low*volume),middle:Math.round(group.middle*volume),high:Math.round(group.high*volume)}
}
