import { erase } from './privacy-flow.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { harness } from './harness.mjs'

// Native CSV -> authenticated upload -> inert preview -> shared inventory ->
// reconciliation and accountable sign-off -> guarded reversal, for every provider.
test('a host moves native provider exports into reconciled listings, guests and owner balances, then safely undoes', async () => {
 let feedText='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n'
 const h=await harness({now:'2026-10-17T12:00:00Z',outbound:()=>new Response(feedText,{headers:{'content-type':'text/calendar'}})})
 try{
  for(const provider of ['guesty','hostaway','ownerrez']){
   const dir=`tests/fixtures/movein/${provider}`
   const files=await Promise.all((await readdir(dir)).filter(name=>name.endsWith('.csv')).map(async name=>({name,text:await readFile(`${dir}/${name}`,'utf8')})))
   const form=new FormData();form.set('provider',provider);form.set('asOf','2026-10-17')
   for(const file of files)form.append('sourceFiles',new File([file.text],file.name,{type:'text/csv'}))
   // Browser forms include an empty optional supplementary input.
   form.append('sourceFiles',new File([],''))
   const encoded=new Response(form),multipart=new Uint8Array(await encoded.arrayBuffer()),contentType=encoded.headers.get('content-type')
   const denied=await h.mf.dispatchFetch(h.origin+'/app/action?name=import.provider.preview&returnTo=/app/import',{method:'POST',headers:{origin:h.origin,'content-type':contentType},body:multipart})
   assert.equal(denied.status,401)
   const response=await h.mf.dispatchFetch(h.origin+'/app/action?name=import.provider.preview&returnTo=/app/import',{method:'POST',headers:{origin:h.origin,cookie:h.owner,'content-type':contentType},body:multipart})
   assert.equal(response.status,200,await response.clone().text())
   let state=await h.accessState(),job=state.importJobs.find(j=>j.provider===provider)
   assert.ok(job,`${provider} preview saved: ${(await response.text()).match(/role="alert"[^>]*>([^<]+)/)?.[1]}`);assert.equal(state.properties.length,0)
   assert.equal(job.plan.refusals.length,0,JSON.stringify(job.plan.refusals))
   if(provider==='guesty')assert.equal(job.receipt.omissions.filter(field=>field.field==='Title').length,2)
   assert.ok(job.plan.homes.length>0);assert.ok(job.plan.stays.length>0);assert.ok(job.plan.guests.length>0);assert.ok(job.plan.balances.length>0)
   assert.deepEqual(job.reconciliation.source,{reservations:3,futureNights:7,ownerBalanceCents:175042})
   assert.ok(job.reconciliation.matched,JSON.stringify(job.reconciliation))
   await h.cmd('import.provider.apply',{id:job.id,fingerprint:'not-reviewed'},h.owner,409)
   job=await h.cmd('import.provider.apply',{id:job.id,fingerprint:job.fingerprint})
   state=await h.accessState();assert.equal(state.bookings.length,job.plan.stays.length);assert.equal(state.properties.length,job.plan.homes.length)
   assert.ok(job.reconciliation.matched)
   assert.deepEqual(job.reconciliation.source,job.reconciliation.destination)
   assert.equal((await h.db.prepare('SELECT COUNT(*) n FROM cb_movein_guests').first()).n,job.plan.guests.length)
   assert.equal((await h.db.prepare('SELECT SUM(amount_cents) n FROM cb_opening_balances').first()).n,job.reconciliation.source.ownerBalanceCents)
   for(const home of job.plan.homes)for(const link of home.links)assert.ok(state.connections.some(c=>c.propertyId===`migrate:${provider}:${home.externalId}`&&c.channel===link.channel&&c.url===link.url))
   const first=state.bookings.find(b=>b.status==='confirmed'),exports=state.exports.find(e=>e.propertyId===first.propertyId)
   const feed=await h.send(`/ical/${exports.token}/all.ics`)
   assert.equal(feed.status,200);assert.ok(feed.text.includes(first.start.replaceAll('-','')))
   await h.cmd('import.provider.signoff',{id:job.id,fingerprint:job.fingerprint},h.owner,400)
   const signed=await h.cmd('import.provider.signoff',{id:job.id,fingerprint:job.fingerprint,confirm:'yes'})
   assert.equal(signed.status,'signed-off')
   await h.cmd('import.provider.undo',{id:job.id})
   state=await h.accessState();assert.equal(state.properties.length,0);assert.equal(state.bookings.length,0);assert.equal(state.connections.length,0);assert.ok(state.guests.every(g=>g.erasedAt&&g.identities.length===0&&g.facts.length===0&&g.consents.length===0),'undo leaves no active or personal guest origins')
   assert.equal((await h.db.prepare('SELECT COUNT(*) n FROM cb_opening_balances').first()).n,0)
   assert.equal((await h.db.prepare('SELECT COUNT(*) n FROM cb_movein_guests').first()).n,0)
   // A duplicate source row is named, excluded and remains visible in source
   // counts; unexplained differences cannot be signed off.
   const native=files.find(f=>f.name==='reservations.csv')
   const lines=native.text.trimEnd().split('\n'),badFiles=files.map(f=>f===native?{...f,text:f.text.trimEnd()+'\n'+lines[1].replace('Alex Morgan','Refused duplicate guest')+'\n'}:f)
   const bad=await h.cmd('import.provider.preview',{provider,files:badFiles,asOf:'2026-10-17'})
   assert.ok(bad.plan.refusals.some(r=>r.file===native.name&&r.row>1&&r.externalId))
   assert.ok(!bad.reconciliation.matched)
   const imported=await h.cmd('import.provider.apply',{id:bad.id,fingerprint:bad.fingerprint})
   assert.ok(!(await h.accessState()).bookings.some(b=>b.guestName==='Refused duplicate guest'))
   await h.cmd('import.provider.signoff',{id:bad.id,fingerprint:bad.fingerprint,confirm:'yes'},h.owner,400)
   const explained={id:bad.id,fingerprint:bad.fingerprint,confirm:'yes',refusalsExplanation:'Duplicate exported source row excluded; original reservation retained once.'}
   for(const d of imported.reconciliation.differences)explained[`${d.metric}Explanation`]='Duplicate row in source export; Cabin retains the one original reservation.'
   await h.cmd('import.provider.signoff',explained)
   await h.cmd('import.provider.undo',{id:bad.id})
   // Imported stays reject overlap requests before cutover and undo refuses
   // subsequent native edits or dependent work.
   const again=await h.cmd('import.provider.preview',{provider,files,asOf:'2026-10-17'})
   await h.cmd('import.provider.apply',{id:again.id,fingerprint:again.fingerprint})
   state=await h.accessState();const booking=state.bookings.find(b=>b.status==='confirmed')
   const clash=await h.cmd('reservation.request',{propertyId:booking.propertyId,channel:'direct',start:booking.start,end:booking.end,guestName:'Alex Overlap'})
   assert.equal(clash.status,'declined');assert.equal((await h.accessState()).bookings.length,state.bookings.length)
   const connection=state.connections.find(c=>c.propertyId===booking.propertyId&&c.channel===booking.channel)
   assert.ok(connection,'imported channel connection retained')
   {
    await h.cmd('channel.sync',{id:connection.id})
    assert.ok((await h.accessState()).bookings.some(b=>b.id===booking.id&&b.status==='confirmed'),'empty feed keeps imported hold')
    feedText=`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:channel-adopted-${provider}\r\nDTSTART;VALUE=DATE:${booking.start.replaceAll('-','')}\r\nDTEND;VALUE=DATE:${booking.end.replaceAll('-','')}\r\nSUMMARY:Reserved\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`
    await h.cmd('channel.sync',{id:connection.id})
    const adopted=(await h.accessState()).bookings
    assert.equal(adopted.length,state.bookings.length);assert.equal(adopted.find(b=>b.id===booking.id).source,'feed')
    assert.equal(adopted.find(b=>b.id===booking.id).guestName,booking.guestName)
    feedText='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n'
   }
   await h.cmd('booking.details',{id:booking.id,revision:(await h.accessState()).bookings.find(row=>row.id===booking.id).revision,guestName:'A native correction'})
   await h.cmd('import.provider.undo',{id:again.id},h.owner,409)
   // Erasure retires all personal source custody and the opening balance.
   for(const p of (await h.accessState()).properties)await erase(h,{entity:'property',id:p.id,revision:p.revision})
   assert.equal((await h.accessState()).properties.length,0)
   assert.equal((await h.db.prepare('SELECT COUNT(*) n FROM cb_movein_guests').first()).n,0)
  }
 }finally{await h.close()}
})

test('Guesty rehearsal accounts for every source row, preserves scoped users and keeps import and replay silent', async () => {
 const h=await harness({now:'2026-12-02T12:00:00Z',outbound:()=>new Response('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n')})
 try{
  const dir='tests/fixtures/movein/guesty-rehearsal'
  const files=await Promise.all((await readdir(dir)).filter(name=>name.endsWith('.csv')).map(async name=>({name,text:await readFile(`${dir}/${name}`,'utf8')})))
  const input={provider:'guesty',asOf:'2026-12-02',files}
  const expected={homes:[14,12,2],reservations:[99,96,3],guestContacts:[99,96,3],members:[7,5,2],owners:[6,6,0],balances:[12,12,0],links:[4,3,1]}
  const counts=Object.fromEntries(Object.entries(expected).map(([type,[count,carried,reportedNotCarried]])=>[type,{in:count,carried,reportedNotCarried}]))
  const count=async table=>(await h.db.prepare(`SELECT count(*) AS n FROM ${table}`).first()).n
  const changes=async()=>Promise.all(['cb_events','cb_approvals','cb_provider_moveins','cb_records','cb_members','oa_operators','oa_tokens','rer_mail_development_outbox'].map(count))
  await h.cmd('import.provider.preview',input,'',401)
  const authorization='Bearer '+(await h.cmd('agent.create',{label:'Move in restriction check'})).token
  const denied=await h.send('/api/cabin/agent/command',{name:'import.provider.preview',input},'',{authorization})
  assert.equal(denied.status,403)
  const [preview,samePreview]=await Promise.all([h.cmd('import.provider.preview',input),h.cmd('import.provider.preview',{...input,files:[...files].reverse()})])
  assert.equal(preview.id,samePreview.id)
  assert.equal(preview.receipt.state,'planned')
  assert.deepEqual(preview.receipt.counts,counts)
  assert.equal((await h.state()).properties.length,0)
  assert.equal(await count('cb_members'),0)
  assert.equal(await count('cb_provider_moveins'),1)
  assert.ok(preview.receipt.omissions.some(o=>o.field==='General notes'&&o.externalId==='6624410a0f00000000000107'))
  assert.ok(!JSON.stringify(preview.receipt).includes('example.com'))
  const approval={id:preview.id,fingerprint:preview.fingerprint}
  await h.cmd('import.provider.apply',{...approval,fingerprint:'changed'},h.owner,409)
  const applied=await h.cmd('import.provider.apply',approval)
  assert.equal(applied.receipt.state,'saved')
  assert.deepEqual(applied.receipt.counts,counts)
  const state=await h.state()
  assert.equal(state.bookings.length,96)
  assert.equal(state.bookings.filter(b=>b.status==='cancelled').length,4)
  assert.equal(state.bookings.filter(b=>b.guestEmail==='stay-00-00@example.com').length,2)
  assert.equal(state.scheduled.length,0)
  assert.equal(state.notices.length,0)
  assert.equal(await count('oa_tokens'),0)
  assert.equal(await count('cb_member_offboarding'),0)
  assert.equal(await count('rer_mail_development_outbox'),0)
  assert.deepEqual((await h.db.prepare("SELECT status,count(*) n FROM oa_operators WHERE role='member' GROUP BY status").all()).results,[{status:'active',n:4}])
  const manager=state.members.find(m=>m.name==='Cécile Quinn')
  assert.deepEqual(manager.scope.actions,['calendar:read','reservations:read'])
  assert.equal(manager.scope.propertyIds.length,12)
  assert.equal(state.members.find(m=>m.name==='Dani Ng').active,false)
  assert.ok(!state.members.some(m=>m.name==='Oli Pike'))
  const initial=await changes()
  assert.equal((await h.cmd('import.provider.preview',{...input,files:[...files].reverse()})).id,preview.id)
  assert.deepEqual((await h.cmd('import.provider.apply',approval)).receipt,applied.receipt)
  assert.deepEqual(await changes(),initial)
  const applyPage=await h.send('/app/import',undefined,h.owner)
  assert.match(applyPage.text,/Source row receipt/)
  assert.match(applyPage.text,/Guest contact belongs to a refused reservation/)
  assert.match(applyPage.text,/Excluded fields/)
  assert.match(applyPage.text,/Portal access withheld/)
  const ownerView=await h.send('/app/owners/preview?property=migrate:guesty:6624400a0f00000000000006',undefined,h.owner)
  assert.match(ownerView.text,/No owner access/)
  await h.send('/owners/signin',{email:'owner-6@example.com'})
  assert.equal(await count('cb_owner_links'),0)

  // These are customer-requested local sink messages, after checking that the
  // import itself and a Worker tick sent zero messages.
  await (await h.mf.getWorker()).scheduled({cron:'*/5 * * * *'})
  assert.equal(await count('rer_mail_development_outbox'),0)
  const sample=[
   ['FT0107','Juniper · Caché','李 Jordan','2026-12-03','2026-12-05','booking.com','America/New_York'],
   ['FT0207','Cedar & Stone','Iñaki Reyes','2026-12-04','2026-12-06','direct','America/Los_Angeles'],
   ['FT0307','Café on Alder','Zoë O’Connor','2026-12-05','2026-12-07','airbnb','America/Chicago'],
   ['FT0407','High Desert Casita','Łukasz Nowak','2026-12-06','2026-12-08','vrbo','America/Phoenix'],
   ['FT0507','Hale Mālie','Renée Núñez','2026-12-07','2026-12-09','booking.com','Pacific/Honolulu'],
  ]
  const access=await h.accessState()
  for(const [ref,home,guest,start,end,channel,zone] of sample){
   const booking=state.bookings.find(b=>b.channelRef===ref)
   const property=state.properties.find(p=>p.id===booking.propertyId)
   const settings=state.homeSettings.find(p=>p.id===booking.propertyId)
   assert.deepEqual([property.name,booking.guestName,booking.start,booking.end,booking.channel,settings.timeZone,booking.status],[home,guest,start,end,channel,zone,'confirmed'])
   const page=await h.send('/app/calendar?reservation='+encodeURIComponent(booking.id),undefined,h.owner)
   assert.equal(page.status,200)
   assert.ok(page.text.includes(ref))
   const link=access.guestPortalLinks.find(l=>l.bookingId===booking.id)
   const path='/stay/'+link.token
   assert.equal((await h.send(path+'/api',undefined,'',{accept:'application/json'})).status,401)
   const guestSession=await h.verifyGuest(path)
   const customer=await h.send(path+'/api',undefined,guestSession,{accept:'application/json'})
   assert.equal(customer.status,200)
   assert.deepEqual(customer.value.reservation,{id:booking.id,guestName:guest,status:'confirmed',start,end})
   assert.equal(customer.value.home,home)
   const customerPage=await h.send(path,undefined,guestSession)
   assert.equal(customerPage.status,200)
   assert.ok(customerPage.text.includes('Your stay'))
  }
  await h.db.prepare("UPDATE cb_records SET data=json_set(data,'$.code','2026') WHERE id=(SELECT id FROM cb_records WHERE kind='codes' LIMIT 1)").run()
  // Source-supplied channel references are free text. Only typed dates may
  // bypass PIN redaction when their calendar year happens to match a code.
  await h.db.prepare("UPDATE cb_records SET data=json_set(data,'$.channelRef','entry code 2026') WHERE kind='bookings' AND json_extract(data,'$.channelRef')='FT0207'").run()
  const memberSession=await h.signIn('cecile.quinn@example.com')
  assert.equal((await h.send('/app/calendar',undefined,memberSession)).status,200)
  assert.equal((await h.send('/app/statements',undefined,memberSession)).status,403)
  const memberState=await h.state(memberSession)
  assert.equal(memberState.bookings.find(b=>b.channelRef==='FT0107').start,'2026-12-03')
  assert.ok(!memberState.bookings.some(b=>b.channelRef==='entry code 2026'))
  assert.deepEqual(memberState.codes,[])
  await h.cmd('import.provider.undo',{id:preview.id},h.owner,409)
 }finally{await h.close()}
})

const cutoverHome = { name: 'cabin-cutover-homes.csv', text:
 'Provider,Record type,Listing ID,Listing name,Owner name,Owner email,Commission percent\nguesty,home,H1,Juniper,Rae Ellis,rae@example.com,18.50' }
const ownerReport = (rows) => ({name:'owners.csv', text:'Name,Email,Number of properties,Owners Portal activation,Preferred language\n'+rows})
const activeOwner = 'Rae Ellis,rae@example.com,1,Active,French'
const reservations = { name:'Guesty reservations.csv', text:
 "Confirmation code,Listing ID,Listing’s nickname,Guest’s name,Check-in,Check-out,Integration,Status\nAB123,H1,Juniper,Alex Morgan,2026-12-03,2026-12-06,Airbnb,Confirmed" }
const balanceCsv = (rows) => ({name:'cabin-cutover-balances.csv',text:
 'Provider,Record type,Listing ID,Owner email,Balance ID,Opening balance,Currency,As of\n'+rows})
const balance = (id,amount,email='rae@example.com',currency='USD') => ['guesty','balance','H1',email,id,amount,currency,'2026-12-02'].join(',')
const review = (h,files) => h.cmd('import.provider.preview',{provider:'guesty',asOf:'2026-12-02',files:[cutoverHome,...files]})
const apply = (h,job) => h.cmd('import.provider.apply',{id:job.id,fingerprint:job.fingerprint})

test('Guesty counts each refused balance and saves exact signed USD cents', async () => {
 const h=await harness()
 try{
  const rows=[balance('good','-0.29'),balance('good','-0.29'),balance('other','145.07','other@example.com'),balance('foreign','100','rae@example.com','EUR')]
  const job=await apply(h,await review(h,[balanceCsv(rows.join('\n'))]))
  assert.deepEqual(job.receipt.counts.balances,{in:4,carried:1,reportedNotCarried:3})
  assert.deepEqual(job.receipt.differences,[])
  assert.deepEqual(job.reconciliation.destination,{reservations:0,futureNights:0,ownerBalanceCents:-29})
  assert.equal(job.reconciliation.source.ownerBalanceCents,14449)
 }finally{await h.close()}
})

test('Guesty refuses a total outside exact cents after dropping a rejected balance', async () => {
 const h=await harness()
 try{
  const rows=[balance('one','90071992547409.91'),balance('wrong-owner','-0.03','other@example.com'),balance('two','0.02')]
  const input={provider:'guesty',asOf:'2026-12-02',files:[cutoverHome,balanceCsv(rows.join('\n'))]}
  const response=await h.send('/api/cabin/command',{name:'import.provider.preview',input},h.owner)
  assert.equal(response.status,422)
  assert.equal((await h.db.prepare('SELECT count(*) n FROM cb_provider_moveins').first()).n,0)
 }finally{await h.close()}
})

test('Guesty recognizes reservations by exported columns even with the vendor in the filename', async () => {
 const h=await harness()
 try{
  const job=await apply(h,await review(h,[reservations]))
  assert.deepEqual(job.receipt.counts.reservations,{in:1,carried:1,reportedNotCarried:0})
  assert.equal((await h.state()).bookings[0].channelRef,'AB123')
 }finally{await h.close()}
})

test('Guesty reads a reservations report customized to use Reservation ID without Confirmation code',async()=>{
 const h=await harness()
 try{
  const file={name:'reservations.csv',text:reservations.text.replace('Confirmation code','Reservation ID')}
  const job=await apply(h,await review(h,[file]))
  assert.equal(job.reconciliation.destination.reservations,1)
  assert.equal((await h.state()).bookings[0].channelRef,'AB123')
 }finally{await h.close()}
})

test('Guesty includes all unmapped owner fields in the receipt without their values',async()=>{
 const h=await harness()
 try{
  const job=await review(h,[ownerReport(activeOwner)])
  assert.ok(job.receipt.omissions.some(o=>o.file==='owners.csv'&&o.row===2&&o.field==='Preferred language'))
  assert.ok(!JSON.stringify(job.receipt).includes('French'))
 }finally{await h.close()}
})

test('Guesty grants portal access only with unambiguous active owner evidence',async(t)=>{
 const h=await harness()
 try{
  for(const [label,files] of [
   ['missing owners report',[]],
   ['unreadable owners report',[{name:'owners.csv',text:'Email,Email\nrae@example.com,rae@example.com'}]],
   ['conflicting owner rows',[ownerReport(activeOwner+'\nRae Ellis,rae@example.com,1,Suspended,French')]],
  ])await t.test(label,async()=>{
   const job=await review(h,files)
   assert.equal(job.plan.homes[0].settings?.ownerPortalBlocked,true)
   if(files[0]?.text.includes('Suspended'))assert.deepEqual(job.receipt.counts.owners,{in:2,carried:0,reportedNotCarried:2})
   await apply(h,job)
   await h.send('/owners/signin',{email:'rae@example.com'})
   assert.equal((await h.db.prepare('SELECT COUNT(*) n FROM cb_owner_links').first()).n,0)
   await h.cmd('import.provider.undo',{id:job.id})
  })
 }finally{await h.close()}
})

test('Guesty withholds a team grant when duplicate source rows disagree on access',async()=>{
 const h=await harness()
 try{
  const files=[{name:'users.csv',text:'Name,Email,Role,Status\nAvery,avery@example.com,Housekeeper,Active\nAvery,avery@example.com,Housekeeper,Suspended'},
   {name:'cabin-cutover-access.csv',text:'Provider,Record type,Email,Guesty role,Guesty access state,Cabin role,Assigned listing IDs,Cabin actions\nguesty,member,avery@example.com,Housekeeper,Active,cleaner,H1,operations:read'}]
  const job=await apply(h,await review(h,files))
  assert.deepEqual(job.receipt.counts.members,{in:2,carried:0,reportedNotCarried:2})
  assert.equal((await h.db.prepare('SELECT COUNT(*) n FROM cb_members').first()).n,0)
 }finally{await h.close()}
})

test('Guesty undo preserves post-import owner documents and their property',async()=>{
 const h=await harness()
 try{
  const job=await apply(h,await review(h,[ownerReport(activeOwner)]))
  const propertyId='migrate:guesty:H1'
  const doc=await h.cmd('owner.document.add',{propertyId,kind:'invoice',title:'Supplies',content:'Local supplier invoice.'})
  const response=await h.send('/api/cabin/command',{name:'import.provider.undo',input:{id:job.id}},h.owner)
  assert.equal(response.status,409)
  assert.ok(await h.db.prepare('SELECT 1 FROM cb_owner_documents d JOIN cb_properties p ON p.id=d.property_id WHERE d.id=?').bind(doc.id).first())
 }finally{await h.close()}
})

test('an undone Guesty receipt stays empty when the same property is imported again',async()=>{
 const h=await harness()
 try{
  const files=[ownerReport(activeOwner)],first=await apply(h,await review(h,files))
  await h.cmd('import.provider.undo',{id:first.id})
  const second=await apply(h,await review(h,files))
  assert.notEqual(first.id,second.id)
  const old=(await h.state()).importJobs.find(j=>j.id===first.id)
  assert.equal(old.receipt.counts.homes.carried,0)
  assert.equal(old.receipt.counts.owners.carried,0)
 }finally{await h.close()}
})

test('an unapplied Guesty preview refreshes after a conflicting import is undone',async()=>{
 const h=await harness()
 try{
  const first=await apply(h,await review(h,[ownerReport(activeOwner)]))
  const files=[balanceCsv(balance('opening','1.01'))]
  const blocked=await review(h,files)
  assert.equal(blocked.plan.homes.length,0)
  await h.cmd('import.provider.undo',{id:first.id})
  const fresh=await review(h,files)
  assert.equal(fresh.plan.homes.length,1)
  const applied=await apply(h,fresh)
  assert.equal(applied.reconciliation.destination.ownerBalanceCents,101)
 }finally{await h.close()}
})

test('Guesty excludes unknown owner status values and reports conflicting portal columns',async()=>{
 const h=await harness()
 try{
  const job=await review(h,[{name:'owners.csv',text:'Name,Email,Owners Portal activation,Owner registration status\nRae Ellis,rae@example.com,Active,Not registered'}])
  assert.equal(job.plan.homes[0].settings?.ownerPortalBlocked,true)
  assert.deepEqual(job.receipt.counts.owners,{in:1,carried:0,reportedNotCarried:1})
 }finally{await h.close()}
})

test('Guesty undo retains a home referenced by a later explicit team grant',async()=>{
 const h=await harness()
 try{
  const job=await apply(h,await review(h,[ownerReport(activeOwner)]))
  const propertyId='migrate:guesty:H1'
  const member=await h.cmd('member.save',{name:'Avery',email:'avery@example.com',pmsRole:'cleaner',actions:['operations:read'],propertyIds:[propertyId],active:true})
  const response=await h.send('/api/cabin/command',{name:'import.provider.undo',input:{id:job.id}},h.owner)
  assert.equal(response.status,409)
  assert.ok((await h.state()).members.find(m=>m.id===member.id)?.scope.propertyIds.includes(propertyId))
  assert.ok(await h.db.prepare('SELECT 1 FROM cb_properties WHERE id=?').bind(propertyId).first())
 }finally{await h.close()}
})

test('Guesty portal suspension belongs to the departing owner on an approved transfer',async()=>{
 const h=await harness()
 try{
  await apply(h,await review(h,[ownerReport(activeOwner.replace('Active','Suspended'))]))
  const home=(await h.state()).properties[0]
  await h.cmd('owner.transfer',{propertyId:home.id,propertyRevision:home.revision,ownerName:'Robin Bell',ownerEmail:'robin@example.com',reason:'Verified purchase of the property'})
  for(const email of ['rae@example.com','robin@example.com'])await h.send('/owners/signin',{email})
  const links=await h.db.prepare('SELECT email FROM cb_owner_links ORDER BY email').all()
  assert.deepEqual(links.results,[{email:'robin@example.com'}])
 }finally{await h.close()}
})
