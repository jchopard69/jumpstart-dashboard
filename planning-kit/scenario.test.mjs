import {bands,scenario} from '../lib/ideas/scenario.ts'
import assert from 'node:assert/strict'
const now=Date.parse('2027-01-01')
const rows=[0,2,4,6,8,10,12,9000,null,-1,Infinity].map((x,i)=>({id:String(i),account:'a',format:'Reel',values:{Vues:x},date:'2026-12-01'}))
const extra=[rows[4],{...rows[4],account:'b',id:'other'},{...rows[4],id:'new',date:'2026-12-29'},{...rows[1],id:'invalid',date:'bad'}]
const [r]=bands(rows.concat(extra),'a','Vues',now)
assert.equal(r.n,8)
assert.deepEqual(scenario(r,2),{low:7,middle:14,high:21})
assert.equal(scenario(r,13),null)
assert.equal(scenario(bands(rows.slice(1),'a','Vues',now)[0],2),null)
assert.equal(bands(rows,'a','Impressions',now).length,0)
assert.equal(bands(rows,'b','Vues',now).length,0)
console.log('Scénarios OK')
