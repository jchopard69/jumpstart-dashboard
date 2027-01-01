import {rank} from '../lib/veille/rank.ts'
import assert from 'node:assert/strict'
const now=Date.parse('2027-01-01')
const rows=[200,100,100,500,40,95].map((score,i)=>({observed:'2027-01-01',published:'2026-12-'+(31-i),prior_score:150,prior_at:'2026-12-30',post_id:String(i),handle:'league',network:'instagram',score}))
const [r]=rank(rows,now)
assert.equal(r.standout,true)
assert.equal(r.gain,50)
assert.equal(r.factor,2)
assert.equal(rank(rows.slice(0,5),now).some(p=>p.standout),false)
assert.equal(rank(rows,now+32*86400000).some(p=>p.fresh),false)
rows[3].network='tiktok'
assert.equal(rank(rows,now).some(p=>p.standout),false)
console.log('Veille OK')
