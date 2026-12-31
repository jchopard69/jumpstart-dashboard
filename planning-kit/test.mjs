import {normalize,publish} from '../lib/planning/core.ts'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const a={id:'a',platform:'instagram',external_account_id:'123'}
const input={due:'2035-02-12T10:00Z',state:'scheduled',title:'Test',media:'https://assets.test/a.jpg',targets:[{id:'a',text:''}],caption:'Test'}
assert.equal(normalize(input,[a],['assets.test']).targets[0].external,'123')
assert.throws(()=>normalize(input,[],['assets.test']))
assert.throws(()=>normalize(input,[a],[]))
assert.throws(()=>normalize({...input,targets:input.targets.concat(input.targets)},[a],['assets.test']))
assert.throws(()=>normalize({...input,due:'2020-01-01'},[a],['assets.test']))
const calls=[]
const send=async(url,opt)=>{calls.push([url,opt.body]);return Response.json({id:String(calls.length)})}
assert.equal(await publish(a,'Photo',input.media,'fake','v99.0',send),'2')
assert.equal(calls[1][1].get('creation_id'),'1')
assert.equal(await publish({...a,platform:'facebook'},'Texte','','fake','v99.0',send),'3')
assert.equal(calls[2][1].get('message'),'Texte')
await assert.rejects(publish(a,'Photo',input.media,'fake','v99.0',async()=>Response.json({error:true})))
class Element{
 style={};classList={add(){}}
 get lastChild(){return this.children.at(-1)}
 setAttribute(name,value){this[name]=value}
 removeAttribute(){} load(){} pause(){}
 value='';children=[];selectedOptions=[{text:'LNH'}]
 append(e){this.children.push(e)} add(e){if(!this.children.length)this.value=e.value;this.append(e)}
 replaceChildren(){this.children=[]} showModal(){} close(){} querySelectorAll(){return []}
}
const nodes={},getElementById=id=>nodes[id]??=new Element()
let stored=null
const ctx=vm.createContext({matchMedia:()=>({matches:false}),Image:Element,crypto,Option:class{constructor(text,value){this.value=value}},structuredClone,localStorage:{getItem:()=>stored,setItem:(k,v)=>stored=v},document:{querySelector:getElementById,getElementById,createElement:()=>new Element(),querySelectorAll:()=>[]}})
const run=s=>vm.runInContext(s,ctx)
run(readFileSync('planning-kit/ui.html','utf8').split('<script>')[1].split('</script>')[0])
assert.ok([35,42,49].includes(nodes.board.children.length))
run("$('week').onclick()")
assert.equal(nodes.board.children.length,14)
run("edit(null,'2035-04-04');$('title').value='Test';$('caption').value='texte';$('profiles').children[0].onclick();$('profiles').children[1].onclick();p.targets[1].text='variante'")
await run("save('scheduled')")
assert.equal(JSON.parse(stored).posts[0].targets[1].text,'variante')
run("$('client').value='1';view='all';render()")
assert.equal(nodes.board.children.length,1)
assert.equal(run("utc('2030-07-12T20:30')"),'2030-07-12T18:30:00.000Z')
assert.equal(run("utc('2030-01-12T20:30')"),'2030-01-12T19:30:00.000Z')
assert.throws(()=>run("utc('2027-03-28T02:30')"))
assert.throws(()=>run("utc('2027-10-31T02:30')"))
console.log('OK · règles, Meta simulé, planning avec DOM simulé, horaires Paris')
const {reelStep}=await import('../lib/planning/core.ts')
const patch={...input,kind:'reel',media:'https://assets.test/clip.mp4',targets:[{id:'a',text:'',cover:input.media}]}
const target=normalize(patch,[a],['assets.test']).targets[0]
assert.throws(()=>normalize(patch,[a],['other.test']))
assert.throws(()=>normalize({...patch,targets:[{...target,offset:20}]},[a],['assets.test']))
const requests=[]
const responses=[{id:'22'},{status_code:'IN_PROGRESS'},{status_code:'FINISHED'},{id:'300'},{id:'33'}]
const step=t=>reelStep(t,patch.media,'But','fake','v99.0',async(url,opt)=>{
 requests.push([url,opt.body]);return Response.json(responses.shift())
})
const pending=await step(target)
assert.equal(requests[0][1].get('cover_url'),input.media)
assert.equal(pending.container,'22')
assert.equal(await step(pending),pending)
assert.equal((await step(pending)).result,'Publié · 300')
assert.equal(requests.filter(([u])=>u.endsWith('/media_publish')).length,1)
await step({...target,cover:'',offset:1340})
assert.equal(requests.at(-1)[1].get('thumb_offset'),'1340')
assert.equal(requests.at(-1)[1].has('cover_url'),false)
run("$('client').value='0';edit(null,'2035-04-04');$('title').value='Reel';$('caption').value='vidéo';$('kind').value='reel';format();$('profiles').children[0].onclick();p.targets[0].offset=3420;$('media').value='https://assets.test/clip.mp4'")
await run("save('scheduled')")
assert.equal(JSON.parse(stored).posts[0].targets[0].offset,3420)
await run("$('month').value='2026-12';refreshReport()")
assert.equal(nodes.stats.children.length,4)
console.log('OK · Reel, JPEG, position vidéo, suivi asynchrone, rapport')

run("edit(null,'2035-02-05');$('profiles').children[0].onclick()")
assert.equal(nodes.profiles.children[0]['aria-pressed'],'true')
assert.equal(nodes.tabs.children.length,1)
assert.ok(nodes.hint.textContent.includes('JPEG'))
run("$('profiles').children[1].onclick();$('reelBtn').onclick()")
assert.equal(nodes.tabs.children.length,2)
assert.ok(nodes.hint.textContent.includes('Facebook'))
run("$('profiles').children[1].onclick();$('media').value='https://assets.test/clip.mp4';mediaChange()")
assert.equal(nodes.hint.textContent,'')
assert.equal(nodes.covers.children.length,1)
console.log('OK · sélection multiple, avertissements, aperçu, miniature')
