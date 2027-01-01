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
const ctx=vm.createContext({URL,matchMedia:()=>({matches:false}),Image:Element,crypto,Option:class{constructor(text,value){this.value=value}},structuredClone,localStorage:{getItem:()=>stored,setItem:(k,v)=>stored=v},document:{querySelector:getElementById,getElementById,createElement:()=>new Element(),querySelectorAll:()=>[]}})
const run=s=>vm.runInContext(s,ctx)
run(readFileSync('planning-kit/ui.html','utf8').split('<script>')[1].split('</script>')[0])
assert.ok([35,42,49].includes(nodes.board.children.length))
run("$('week').onclick()")
assert.equal(nodes.board.children.length,14)
run("edit(null,'2035-04-04');$('title').value='Test';$('caption').value='texte';$('profiles').children[0].onclick();$('profiles').children[1].onclick();p.targets[1].text='variante'")
await run("save('scheduled')")
assert.equal(JSON.parse(stored).posts[0].targets[1].text,'variante')
run("$('client').value='1';view='all';render()")
assert.equal(nodes.board.children[0].className,'empty')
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
assert.ok(nodes.hint.textContent.includes('MP4'))
run("$('profiles').children[1].onclick();$('media').value='https://assets.test/clip.mp4';mediaChange()")
assert.equal(nodes.hint.textContent,'')
assert.equal(nodes.covers.children.length,1)
console.log('OK · sélection multiple, avertissements, aperçu, miniature')
import {facebookStep,linkedinStep} from '../lib/planning/video.ts'
import {publishText} from '../lib/planning/core.ts'
const src='https://jumpstartstudio.fr/movie.mp4',pic='https://jumpstartstudio.fr/thumb.jpg'
const base={id:'a',external:'999',text:'film',platform:'facebook'}
let log=[]
const resp=[{video_id:'321'},{success:true},{success:true},{status:{publishing_phase:{status:'in_progress'}}},{status:{publishing_phase:{status:'complete'}}}]
const facebook=t=>facebookStep(t,src,t.text,'fake','v25.0',async(u,o)=>{log.push([u,o]);return Response.json(resp.shift())})
const uploaded=await facebook(base)
assert.equal(uploaded.container,'321')
assert.equal(log[1][1].headers.file_url,src)
assert.equal(log[2][1].body.get('video_state'),'PUBLISHED')
assert.equal(await facebook(uploaded),uploaded)
assert.equal((await facebook(uploaded)).result,'Publié · 321')
assert.equal(log.filter(([,o])=>o.body?.get('upload_phase')==='finish').length,1)
const li={...base,platform:'linkedin',cover:pic}
const root='https://www.linkedin.com/dms-uploads/',urn='urn:li:video:ABC-1'
const stages=['PROCESSING','AVAILABLE']
let published=0,uploadedParts=[]
const sendLi=async(u,o)=>{
 if(u===src||u===pic){
  assert.equal(o.headers,undefined)
  return new Response(new Uint8Array([0,1,2,3,4]),{headers:{'content-type':u===pic?'image/jpeg':'video/mp4'}})
 }
 if(u.endsWith('initializeUpload')){
  const init=JSON.parse(o.body).initializeUploadRequest
  assert.equal(init.owner,'urn:li:organization:999')
  if(u.includes('/images'))return Response.json({value:{image:'urn:li:image:XYZ',uploadUrl:root+'image'}})
  assert.equal(init.uploadThumbnail,true)
  return Response.json({value:{video:urn,thumbnailUploadUrl:root+'thumb',uploadToken:'',uploadInstructions:[{firstByte:0,lastByte:2,uploadUrl:root+'1'},{firstByte:3,lastByte:6,uploadUrl:root+'2'}]}})
 }
 if(u.startsWith(root)){
  if(u.endsWith('thumb'))assert.equal(o.headers['media-type-family'],'STILLIMAGE')
  else if(!u.endsWith('image'))uploadedParts.push(Array.from(new Uint8Array(o.body)))
  return new Response(null,{status:201,headers:{etag:'"'+u.slice(-1)+'"'}})
 }
 if(u.endsWith('finalizeUpload')){
  assert.deepEqual(JSON.parse(o.body).finalizeUploadRequest.uploadedPartIds,['1','2'])
  return new Response(null,{status:200})
 }
 if(u.endsWith('/posts')){
  published++
  assert.equal(JSON.parse(o.body).content.media.id,urn)
  return new Response(null,{status:201,headers:{'x-restli-id':'post-1'}})
 }
 if(u.endsWith(encodeURIComponent(urn)))return Response.json({status:stages.shift()})
 throw Error('Appel inattendu')
}
const doLi=(t,url=src)=>linkedinStep(t,url,true,'fake','202611',asset=>publishText('linkedin',t.external,t.text,'fake','202611',sendLi,asset),sendLi)
const asset=await doLi(li)
assert.deepEqual(uploadedParts,[[0,1,2],[3,4]])
assert.equal(asset.container,urn)
assert.equal(await doLi(asset),asset)
assert.equal(published,0)
assert.equal((await doLi(asset)).result,'Publié · post-1')
assert.equal(published,1)
await assert.rejects(doLi(li,'https://invalid.example/video.mp4'),/Source non autorisée/)
assert.equal((await linkedinStep(li,pic,false,'fake','202611',async()=>'',sendLi)).container,'urn:li:image:XYZ')
run("$('profiles').children[1].onclick();$('profiles').children[2].onclick();preview()")
assert.equal(nodes.tabs.children.length,3)
assert.equal(nodes.covers.children.length,2)
assert.equal(nodes['[data-save="scheduled"]'].disabled,false)
console.log('OK · Reel Facebook, photo et vidéo LinkedIn, fragments, miniature, suivi, sélection des trois réseaux')
import {CHUNK,MAX,rangeFor,readVideo,signVideo} from '../lib/planning/parts.ts'
process.env.ENCRYPTION_SECRET=crypto.randomUUID()
const key=crypto.randomUUID()+'/video/'+crypto.randomUUID()
const link=signVideo(key,MAX)
assert.equal(readVideo(link).size,MAX)
assert.throws(()=>readVideo(link+'0'))
assert.throws(()=>readVideo(signVideo(key,MAX+1)))
assert.deepEqual(rangeFor(null,MAX),[0,MAX-1])
assert.deepEqual(rangeFor('bytes=-1',MAX),[MAX-1,MAX-1])
assert.deepEqual(rangeFor('bytes=10-',MAX),[10,MAX-1])
assert.equal(rangeFor('bytes=12-4',MAX),null)
const segments=Array.from({length:125},(_,i)=>({firstByte:i*CHUNK/2,lastByte:(i+1)*CHUNK/2-1,uploadUrl:root+i}))
let bytesSent=0
const big=await linkedinStep({...li,cover:''},link,true,'fake','202611',async()=>assert.fail(),async(u,o)=>{
 if(u.endsWith('initializeUpload'))return Response.json({value:{video:urn,uploadInstructions:segments}})
 if(u.endsWith('finalizeUpload')){
  assert.equal(JSON.parse(o.body).finalizeUploadRequest.uploadedPartIds.length,125)
  return new Response(null,{status:200})
 }
 assert.ok(u.startsWith(root))
 bytesSent+=o.body.byteLength
 return new Response(null,{status:200,headers:{etag:'part-'+u.slice(root.length)}})
}, {size:MAX,read:async(a,b)=>{assert.ok(b-a+1<=CHUNK*2);return new Uint8Array(b-a+1)},seal:()=>assert.fail()})
assert.equal(bytesSent,MAX)
assert.equal(big.container,urn)
console.log('OK · 500 Mio simulés, 125 parties LinkedIn, lien signé et lecture partielle')
