export type Entry={network:'instagram'|'tiktok';handle:string;title:string;score:number|null;prior_score:number|null;prior_at:string|null;observed:string;published:string;kind:string;post_id:string;sector:number|null;tip:string|null;evidence:string|null}
const day=86400000
export function rank(rows:Entry[],now:number) {
  return rows.map(p=>{
    const age=(now-Date.parse(p.published))/day
    const fresh=age>=0&&age<=30&&now-Date.parse(p.observed)<6*day
    const ref=rows.filter(q=>q.network===p.network&&q.handle===p.handle&&q.post_id!==p.post_id&&
      q.score!==null&&Date.parse(q.published)<Date.parse(p.published)&&Date.parse(q.published)>=Date.parse(p.published)-45*day)
      .map(q=>q.score!).sort((a,b)=>a-b)
    const n=ref.length
    const med=!p.handle.startsWith('topic.')&&n>=5?(ref[Math.floor((n-1)/2)]+ref[Math.floor(n/2)])/2:0
    const factor=med&&p.score!==null?p.score/med:0
    const hours=p.prior_at?(Date.parse(p.observed)-Date.parse(p.prior_at))/3600000:0
    const gain=hours>=12&&p.prior_score!==null&&p.score!==null?p.score-p.prior_score:null
    const standout=fresh&&factor>=2&&age<=14
    return {...p,fresh,n,med,factor,hours,gain,standout,age}
  }).sort((a,b)=>Number(b.standout)-Number(a.standout)||Number(b.fresh)-Number(a.fresh)||(a.standout?b.factor-a.factor:0)||a.age-b.age)
}
