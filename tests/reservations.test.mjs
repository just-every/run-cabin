import { homeDay } from './home-calendar.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { harness } from './harness.mjs'
import { erase } from './privacy-flow.mjs'
const day=n=>homeDay(n, 'America/New_York')
const hostReviewInput = row => ({bookingId:row.bookingId,bookingRevision:row.bookingRevision,revision:row.revision})
const hostReviewDraft = {publicReview:'Took great care of the home.',privateNote:'Thank you for following the checkout instructions.',cleanliness:5,communication:4,houseRules:5}
const runCron = async h => (await h.mf.getWorker()).scheduled({cron:'*/5 * * * *'})
const storedHostReviews = async h => (await h.db.prepare("SELECT data FROM cb_records WHERE kind='hostReviews'").all()).results.map(r=>JSON.parse(r.data))

test('GUEST-004: the checkout clock prepares one Airbnb host review and respects staff decisions and expiry', async () => {
 const h = await harness({now:'2026-11-04T17:00:00Z'})
 try {
  const home = await h.cmd('property.save',{name:'Pacific Loft',ownerName:'Karen',ownerEmail:'karen@stay.example',commissionBps:2000})
  const other = await h.cmd('property.save',{name:'Private Lakeside Home',ownerName:'Luis',ownerEmail:'luis@stay.example',commissionBps:2000})
  await h.cmd('home.settings',{propertyId:home.id,address:'240 Lake Road',timeZone:'America/Los_Angeles',checkInTime:'16:00',checkOutTime:'10:00',checklist:['Ready'],photosRequired:1})
  const importStays = async (propertyId,channel,stays) => {
   const calendar = ['BEGIN:VCALENDAR','VERSION:2.0',...stays.flatMap(([uid,start,end,name]) =>
    ['BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+start,'DTEND;VALUE=DATE:'+end,'SUMMARY:Reserved - '+name,'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
   const draft = await h.cmd('calendar.prepare',{propertyId,channel,calendar})
   await h.cmd('calendar.approve',{id:draft.id,revision:draft.revision})
  }
  await importStays(home.id,'airbnb',[
   ['expired','20261019','20261021','Expired Guest'],
   ['paused','20261101','20261102','Paused Guest'],
   ['reviewed','20261102','20261103','Already Reviewed Guest'],
   ['eligible','20261103','20261104','Eligible Guest'],
  ])
  await importStays(home.id,'vrbo',[['vrbo','20261030','20261101','Vrbo Guest']])
  await importStays(other.id,'airbnb',[['private','20261102','20261104','Private Lakeside Guest']])
  const bookings = Object.fromEntries((await h.state()).bookings.map(b => [b.uid,b]))
  const queue = async (cookie = h.owner) => (await h.state(cookie)).hostReviews
  const entry = (rows,key) => rows.find(r => r.bookingId===bookings[key].id)
  const input = hostReviewInput, scheduled = () => runCron(h), draftText = hostReviewDraft

  let rows = await queue()
  await h.cmd('hostReview.pause',input(entry(rows,'paused')),'',401)
  await h.cmd('hostReview.pause',input(entry(rows,'paused')))
  await h.cmd('hostReview.reviewed',input(entry(rows,'reviewed')))
  await h.cmd('hostReview.reviewed',input(entry(rows,'eligible')),h.owner,409)
  const form = async (name,fields,cookie=h.owner) => {
   const response = await h.mf.dispatchFetch(h.origin+`/app/action?name=${name}&returnTo=%2Fapp%2Freservations`,{
    method:'POST',headers:{origin:h.origin,cookie,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields),
   })
   assert.equal(response.status,200)
   return response.text()
  }
  const settings = {propertyId:home.id,revision:'',enabled:'yes',delayHours:4,...draftText}
  await h.cmd('hostReview.configure',{...settings,delayHours:336},h.owner,400)
  assert.match(await form('hostReview.configure',settings),/Host review template approved/)
  assert.equal(entry(await queue(),'eligible').dueAt,'2026-11-04T22:00:00.000Z')
  assert.equal(entry(await queue(),'eligible').deadline,'2026-11-18T18:00:00.000Z')
  await scheduled()
  assert.equal((await queue()).filter(r => r.draft).length,0,'no draft before checkout')
  await h.restart({now:'2026-11-04T21:59:59Z'})
  await scheduled()
  assert.equal((await queue()).filter(r => r.draft).length,0,'no draft before the configured delay')

  await h.restart({now:'2026-11-04T22:00:00Z'})
  await scheduled()
  rows = await queue()
  const prepared = entry(rows,'eligible')
  assert.equal(rows.filter(r => r.draft).length,1)
  assert.deepEqual(prepared.draft,{...draftText,preparedAt:'2026-11-04T22:00:00.000Z',templateRevision:(await h.state()).hostReviewPolicies[0].revision})
  assert.equal(entry(rows,'paused').paused,true)
  assert.equal(entry(rows,'paused').draft,undefined)
  assert.ok(entry(rows,'reviewed').reviewedAt)
  assert.equal(entry(rows,'reviewed').draft,undefined)
  assert.equal(entry(rows,'expired'),undefined,'no record was prepared for an expired stay')
  assert.equal(entry(rows,'vrbo'),undefined)
  assert.equal(entry(rows,'private').draft,undefined,'no preparation without an approved template for that home')
  assert.deepEqual((await storedHostReviews(h)).filter(r=>r.draft).map(r=>r.bookingId),[bookings.eligible.id],'no hidden drafts in durable records')
  await scheduled()
  assert.deepEqual(entry(await queue(),'eligible'),prepared,'repeated Cron preserves the same draft revision')

  const staff = await h.cmd('member.save',{name:'Riley',email:'riley@stay.example',pmsRole:'reservation',active:true,propertyIds:[home.id],actions:['reservations:read','hostReview.pause','hostReview.edit','hostReview.reviewed']})
  await h.cmd('member.invite',{id:staff.id})
  const cookie = await h.signIn(staff.email)
  const page = await h.send('/app/reservations',undefined,cookie)
  assert.equal(page.status,200)
  assert.match(page.text,/Airbnb host review queue/)
  assert.match(page.text,/Airbnb review deadline <time datetime="2026-11-18T18:00:00.000Z">/)
  assert.match(page.text,/Draft ready/)
  assert.match(page.text,/Copy public review/)
  assert.match(page.text,/Copy private note/)
  assert.match(page.text,/Preparation paused/)
  assert.match(page.text,/Recorded as reviewed/)
  assert.doesNotMatch(page.text,/Private Lakeside|Approve template and save settings/)
  assert.equal(entry(await queue(cookie),'private'),undefined)
  await h.cmd('hostReview.pause',input(entry(rows,'private')),cookie,404)
  const reviewed = { ...draftText,publicReview:'Left the loft spotless.',communication:5 }
  assert.match(await form('hostReview.edit',{...input(prepared),...reviewed},cookie),/Host review draft saved/)
  await h.cmd('hostReview.edit',{...input(prepared),...draftText},cookie,409)
  await scheduled()
  const saved = entry(await queue(),'eligible')
  assert.deepEqual(saved.draft,{...prepared.draft,...reviewed},'later preparation never overwrites staff edits')

  await h.restart({now:prepared.deadline})
  await scheduled()
  const freshCookie = await h.signIn(staff.email)
  const expired = entry(await queue(freshCookie),'eligible')
  assert.equal(expired.expired,true)
  assert.equal(expired.draft,undefined)
  await h.cmd('hostReview.edit',{...input(expired),...draftText},freshCookie,409)
  await h.cmd('hostReview.reviewed',input(expired),freshCookie)
  assert.equal(entry(await queue(freshCookie),'eligible').reviewedAt,prepared.deadline,'staff can record a review already submitted on Airbnb')
  const recorded = (await storedHostReviews(h)).find(r=>r.bookingId===bookings.eligible.id)
  const ownerCookie = await h.signIn(h.auth.OWNER_EMAIL)
  const currentStaff = (await h.state(ownerCookie)).members.find(r=>r.id===staff.id)
  await erase(h,{entity:'member',id:staff.id,revision:currentStaff.revision},ownerCookie)
  const anonymous = await h.db.prepare('SELECT anonymous_id FROM cb_audit_redactions WHERE subject_id=?').bind(recorded.reviewedBy).first()
  assert.ok(anonymous)
  const erased = (await storedHostReviews(h)).find(r=>r.id===recorded.id)
  assert.equal(erased.reviewedBy,anonymous.anonymous_id)
  assert.equal(erased.reviewedAt,recorded.reviewedAt,'staff erasure preserves the already-reviewed decision')
 } finally { await h.close() }
})

test('GUEST-004: a home transfer retires the previous draft and guest erasure removes the replacement', async () => {
 const h = await harness({now:'2026-11-04T22:00:00Z'})
 try {
  const home = name=>h.cmd('property.save',{name,ownerName:'Karen',ownerEmail:'karen@stay.example',commissionBps:2000})
  const original = await home('Pacific Loft'), destination = await home('Lakeside Cottage')
  const booking = await h.cmd('reservation.create',{propertyId:original.id,channel:'airbnb',method:'channel',sourceId:'transfer-stay',start:'2026-11-01',end:'2026-11-03',guestName:'Avery Guest',guestEmail:'avery@stay.example',rentCents:18000,policyName:'Airbnb house policy'})
  const setup = (propertyId,privateNote,delayHours)=>h.cmd('hostReview.configure',{...hostReviewDraft,propertyId,revision:'',enabled:true,delayHours,privateNote})
  await setup(original.id,'Thanks for caring for the private loft.',0)
  await setup(destination.id,'Thanks for caring for the lakeside cottage.',48)
  await runCron(h)
  const oldReview = (await storedHostReviews(h))[0]
  assert.match(oldReview.draft.privateNote,/private loft/)
  const staff = await h.cmd('member.save',{name:'Lakeside Staff',email:'lakeside@stay.example',pmsRole:'reservation',active:true,propertyIds:[destination.id],actions:['reservations:read','hostReview.edit']})
  await h.cmd('member.invite',{id:staff.id})
  const cookie = await h.signIn(staff.email)
  assert.deepEqual((await h.state(cookie)).hostReviews,[])
  const prior = (await h.state()).bookings.find(r=>r.id===booking.id)
  await h.cmd('reservation.amend',{id:prior.id,revision:prior.revision,propertyId:destination.id,start:prior.start,end:prior.end,guestName:prior.guestName,guestEmail:prior.guestEmail})
  await runCron(h)
  const [moved] = (await h.state(cookie)).hostReviews
  assert.equal(moved.bookingId,booking.id)
  assert.equal(moved.draft,undefined,'new staff must not receive the old home’s text')
  assert.doesNotMatch((await h.send('/app/reservations',undefined,cookie)).text,/private loft/)
  assert.equal((await storedHostReviews(h))[0].draft,undefined,'previous text is retired from storage')
  await h.restart({now:moved.dueAt})
  await runCron(h)
  const [replacement] = await storedHostReviews(h)
  assert.equal(replacement.id,oldReview.id)
  assert.match(replacement.draft.privateNote,/lakeside cottage/)
  const current = (await h.state()).bookings.find(r=>r.id===booking.id)
  await erase(h,{entity:'guest',id:current.id,revision:current.revision})
  await runCron(h)
  assert.equal((await storedHostReviews(h))[0].draft,undefined)
  assert.deepEqual((await h.state()).hostReviews,[])
 } finally { await h.close() }
})

test('API-001: a home credential creates a manual stay once and reads only that home',async()=>{
 const h=await harness()
 try{
  const property=(name)=>h.cmd('property.save',{name,ownerName:'Rental owner',ownerEmail:'rental@stay.example',commissionBps:1500})
  const home=await property('API Lake House'),other=await property('API Forest House')
  const linked=await property('API Lake House and Annex')
  await h.cmd('property.profile',{propertyId:linked.id,address:'10 Lake Road, Asheville, NC',occupancyLimit:6,inventoryUnits:[home.id,other.id]})
  const manager=await h.cmd('member.save',{name:'API Manager',email:'api-manager@stay.example',pmsRole:'manager',propertyIds:[home.id],actions:['reservations:read','reservation.create'],active:true})
  await h.cmd('member.invite',{id:manager.id})
  const cookie=await h.signIn(manager.email)
  const landing=await h.send('/app',undefined,cookie)
  assert.equal(landing.headers.get('location'),'/app/reservations')
  const app='/app/people',command='/api/cabin/command'
  const credential={memberId:manager.id,propertyId:home.id,label:'Booking desk'}
  const issue=(input=credential,session=h.owner)=>h.send(command,{name:'reservationApi.issue',input},session)
  const page=await h.send(app,undefined,h.owner)
  assert.match(page.text,/Reservation API credentials/)
  assert.match(page.text,/Issue credential for API Manager/)
  assert.equal((await issue(credential,cookie)).status,403)
  assert.equal((await issue({...credential,propertyId:other.id})).status,403)
  const form=await h.mf.dispatchFetch(h.origin+'/app/action?name=reservationApi.issue&returnTo=%2Fapp%2Fpeople',{
   method:'POST',headers:{origin:h.origin,cookie:h.owner,'content-type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams(credential).toString(),
  })
  assert.equal(form.status,200)
  assert.equal(form.headers.get('cache-control'),'no-store')
  const shown=await form.text(),token=shown.match(/class="token">(cabin_reservation_[a-f0-9]{64})<\/code>/)?.[1]
  assert.ok(token,'the native form displays the new credential once')
  const active=await h.send(app,undefined,h.owner)
  assert.equal(active.text.includes(token),false)
  assert.match(active.text,/Booking desk/)
  const issued=await issue({...credential,label:'Replacement desk'})
  assert.equal(issued.status,200)
  const replacement=issued.value.result
  const base=(p)=>'/api/cabin/v1/properties/'+p.id+'/reservations'
  const auth=(bearer=token)=>({authorization:'Bearer '+bearer})
  const write=(ref,offset=0)=>({sourceId:ref,guestName:'Manual guest',guestEmail:'manual@stay.example',start:day(3+offset),end:day(6+offset),rentCents:54000,feesCents:8000,taxCents:2000,policyName:'Free cancellation',retainedBps:0,noShowBps:10000})
  const post=(key,input=write('MANUAL-001'),path=base(home),bearer=token)=>h.send(path,input,'',{...auth(bearer),'idempotency-key':key})
  const read=(path=base(home),bearer=token)=>h.send(path,undefined,'',auth(bearer))
  assert.equal((await h.send(base(home),undefined,h.owner)).status,401,'the versioned door requires a bearer even for the owner')
  assert.equal((await h.send('/api/cabin/state',undefined,'',auth())).status,401,'the bearer is confined to v1')
  assert.equal((await h.send(base(home),write('MISSING-KEY'),'',auth())).status,400)
  assert.equal((await post('foreign',write('FOREIGN'),base(other))).status,404)
  assert.equal((await post('override', {...write('OVERRIDE'),propertyId:other.id})).status,400)
  await h.cmd('reservation.create',{...write('MANUAL-001',8),propertyId:other.id,method:'manual'})
  await h.cmd('reservation.create',{...write('SHARED',16),propertyId:linked.id,channel:'airbnb',method:'channel'})
  const blocked=await post('shared-nights',write('API-SHARED',17))
  assert.equal(blocked.status,409)
  assert.deepEqual(blocked.value,{error:'Those nights are unavailable'})

  const simultaneous=await Promise.all([post('desk-1'),post('desk-1')])
  assert.deepEqual(simultaneous.map(response=>response.status).sort(),[200,201])
  const created=simultaneous.find(response=>response.status===201)
  const location=created.headers.get('location')
  assert.equal(location,base(home)+'/'+created.value.id)
  assert.deepEqual(simultaneous[0].value,simultaneous[1].value)
  assert.deepEqual(created.value,{id:created.value.id,propertyId:home.id,start:day(3),end:day(6),status:'confirmed',sourceId:'MANUAL-001'})
  assert.equal((await post('desk-1',write('CHANGED'))).status,409)
  assert.equal((await post('overlap',write('OVERLAP'))).status,409,'the native inventory guard applies')
  assert.equal((await post('new-key',write('MANUAL-001',12))).status,409,'source references still deduplicate within the home')
  await h.restart()
  const retry=await post('desk-1',Object.fromEntries(Object.entries(write('MANUAL-001')).reverse()),base(home),replacement.token)
  assert.equal(retry.status,200)
  assert.deepEqual(retry.value,created.value)
  assert.deepEqual((await read(location)).value,created.value)
  const foreign=await h.cmd('reservation.create',{...write('NATIVE-FOREIGN'),propertyId:other.id,method:'manual'})
  const phone=await h.cmd('reservation.create',{...write('NATIVE-PHONE',4),propertyId:home.id,method:'phone'})
  const manual=await h.cmd('reservation.create',{...write('NATIVE-MANUAL',8),propertyId:home.id,method:'manual'})
  assert.equal((await read(base(other))).status,404)
  assert.equal((await read(base(other)+'/'+foreign.id)).status,404)
  assert.equal((await read(base(home)+'/'+foreign.id)).status,404)
  assert.equal((await read(base(home)+'/'+phone.id)).status,404)
  assert.equal((await read('/api/cabin/v1/ledger')).status,404)
  const first=await read(base(home)+'?limit=1')
  const next=await read(base(home)+'?limit=1&after='+first.value.next)
  assert.equal(first.status,200)
  assert.equal(next.status,200)
  assert.equal(next.value.next,null)
  assert.deepEqual([...first.value.reservations,...next.value.reservations].map(row=>row.id).sort(),[created.value.id,manual.id].sort())
  const state=await h.state(),booking=state.bookings.filter(row=>row.propertyId===home.id&&row.lifecycle?.sourceId==='MANUAL-001')
  assert.equal(booking.length,1)
  assert.equal(state.turnovers.filter(turnover=>turnover.bookingId===booking[0].id).length,1)
  assert.match((await h.send('/app/reservations',undefined,cookie)).text,/Manual guest/)
  assert.equal(state.bookings.some(row=>row.lifecycle?.sourceId==='FOREIGN'),false)
  assert.equal(JSON.stringify(state).includes(token),false)

  const revoked=await h.mf.dispatchFetch(h.origin+'/app/action?name=reservationApi.revoke&returnTo=%2Fapp%2Fpeople',{
   method:'POST',headers:{origin:h.origin,cookie:h.owner,'content-type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({id:replacement.id}).toString(),
  })
  assert.equal(revoked.status,200)
  assert.match(await revoked.text(),/Reservation API credential revoked/)
  assert.equal((await read(location,replacement.token)).status,401)
  assert.equal((await post('desk-1',write('MANUAL-001'),base(home),replacement.token)).status,401)
  assert.equal((await read(location)).status,200,'revoking one credential leaves the other intact')

  const grant={id:manager.id,name:manager.name,email:manager.email,pmsRole:'manager',propertyIds:[home.id]}
  const narrowed=await h.cmd('member.save',{...grant,revision:manager.revision,actions:['reservations:read'],active:true})
  assert.equal((await read(location)).status,401,'editing the team grant invalidates existing credentials')
  const readOnly=await issue()
  assert.equal(readOnly.status,200)
  const reader=readOnly.value.result.token
  assert.equal((await read(location,reader)).status,200)
  assert.equal((await post('read-only',write('READ-ONLY',12),base(home),reader)).status,403)
  const offboarded=await h.cmd('member.save',{...grant,revision:narrowed.revision,actions:['reservations:read'],active:false})
  assert.equal((await read(location,reader)).status,401,'offboarding is effective on the next request')
  await h.cmd('member.save',{...grant,revision:offboarded.revision,actions:['reservations:read'],active:true})
  assert.equal((await read(location,reader)).status,401,'reactivation does not revive an old credential')
 }finally{await h.close()}
})

test('RES-002: priced phone stay extends, moves units, reconciles receipts and cancels under frozen policy',async()=>{
 const h=await harness()
 try{
  const home=await h.cmd('property.save',{name:'Lake Loft',ownerName:'Karen',ownerEmail:'karen@stay.example',commissionBps:2000})
  const other=await h.cmd('property.save',{name:'Desert Casita',ownerName:'Luis',ownerEmail:'luis@stay.example',commissionBps:1000})
  const cleaner=await h.person('Ana')
  for(const p of [home,other]){
   await h.cmd('home.settings',{propertyId:p.id,address:'240 Lake Road',timeZone:'America/New_York',checkInTime:'16:00',checkOutTime:'10:00',cleanerId:cleaner.id,checklist:['Ready'],photosRequired:1})
   await h.cmd('ledger.configure',{propertyId:p.id,legalEntity:'Cabin trust'})
  }
  const input={propertyId:home.id,method:'phone',channel:'direct',sourceId:'PHONE-719',guestName:'Megan Ortiz',guestEmail:'megan@stay.example',start:day(3),end:day(6),rentCents:90000,feesCents:10000,taxCents:9000,policyName:'50% of agreed total after booking',retainedBps:5000,noShowBps:10000}
  let b=await h.cmd('reservation.create',input)
  await h.cmd('reservation.create',input,h.owner,409)
  const state=async()=>(await h.accessState()),get=async()=> (await state()).bookings.find(x=>x.id===b.id)
  const amendment={id:b.id,revision:b.revision,...input,end:day(7),rentCents:120000,reason:'Guest requested one extra night',eventId:'PHONE-719-AMEND-1'}
  await h.cmd('reservation.amend',amendment)
  await h.cmd('reservation.amend',amendment) // exact repeated source event is harmless
  await h.cmd('reservation.amend',{...amendment,rentCents:130000},h.owner,409)
  await h.cmd('reservation.amend',{...amendment,eventId:'stale-event'},h.owner,409)
  b=await get();let s=await state()
  assert.equal(b.lifecycle.history.length,2)
  assert.equal(s.turnovers.find(t=>t.bookingId===b.id&&t.status!=='cancelled').windowStart.slice(0,10),day(7))
  assert.ok(s.codes.find(c=>c.bookingId===b.id&&c.holder==='guest'&&c.status==='issued').validUntil.startsWith(day(7)))
  assert.ok(s.scheduled.filter(m=>m.bookingId===b.id&&m.status==='scheduled').every(m=>m.anchor))
  await h.cmd('ledger.post',{operation:'payment',propertyId:home.id,bookingId:b.id,amountCents:80000,sourceId:'bank-receipt-001',sourceRevision:'1',effectiveDate:day(0)})
  b=await get();assert.equal(b.reservationBalance.balanceCents,59000)
  const payment=(await state()).ledger.journals.find(j=>j.sourceType==='payment'&&j.bookingId===b.id)
  await h.cmd('ledger.reverse',{id:payment.id,effectiveDate:day(0)})
  assert.equal((await get()).reservationBalance.balanceCents,139000)
  await h.cmd('ledger.post',{operation:'payment',propertyId:home.id,bookingId:b.id,amountCents:80000,sourceId:'bank-receipt-002',sourceRevision:'1',effectiveDate:day(0)})
  const oldCodes=s.codes.filter(c=>c.bookingId===b.id&&c.status==='issued').map(c=>c.id)
  await h.cmd('reservation.amend',{...amendment,revision:b.revision,propertyId:other.id,eventId:'PHONE-719-MOVE',reason:'Guest accepted the Casita'})
  b=await get();s=await state()
  assert.equal(b.managementTerms.ownerEmail,'luis@stay.example')
  assert.equal(b.lifecycle.allocation.commissionCents,12000)
  assert.ok(oldCodes.every(id=>s.codes.find(c=>c.id===id).status==='revoked'))
  assert.equal(s.turnovers.filter(t=>t.bookingId===b.id&&t.status!=='cancelled').length,1)
  assert.equal(s.turnovers.find(t=>t.bookingId===b.id&&t.status!=='cancelled').propertyId,other.id)
  await h.cmd('reservation.end',{id:b.id,revision:b.revision,outcome:'no_show',reason:'Not yet arrival'},h.owner,409)
  await h.cmd('reservation.end',{id:b.id,revision:b.revision,outcome:'cancelled',reason:'Guest cancellation recorded by phone'})
  b=await get();s=await state()
  assert.equal(b.lifecycle.settledChargeCents,69500)
  assert.equal(b.reservationBalance.balanceCents,-10500)
  assert.equal(b.lifecycle.history.length,4)
  assert.ok(s.codes.filter(c=>c.bookingId===b.id).every(c=>c.status==='revoked'))
  assert.ok(s.scheduled.filter(m=>m.bookingId===b.id).every(m=>m.status!=='scheduled'))
  const legs=s.ledger.journals.flatMap(j=>j.lines);assert.equal(legs.reduce((n,l)=>n+l.debitCents,0),legs.reduce((n,l)=>n+l.creditCents,0))
  const page=await h.send('/app/calendar?reservation='+b.id,undefined,h.owner);assert.match(page.text,/Full reservation revision history/);assert.match(page.text,/Refund due/)
 }finally{await h.close()}
})

test('RES-002: reviewed channel amendments deduplicate, legacy edits fence, and no-show retains saved terms',async()=>{
 const h=await harness()
 try{
  const p=await h.cmd('property.save',{name:'Pine Ridge',ownerName:'Karen',ownerEmail:'karen@stay.example',commissionBps:2000})
  const feed=(end)=>`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:OTA-512\r\nDTSTART;VALUE=DATE:${day(4).replaceAll('-','')}\r\nDTEND;VALUE=DATE:${end.replaceAll('-','')}\r\nSUMMARY:Reserved - Megan Ortiz\r\nEND:VEVENT\r\nEND:VCALENDAR`
  for(const end of [day(6),day(7),day(7)]){const d=await h.cmd('calendar.prepare',{propertyId:p.id,channel:'airbnb',calendar:feed(end)});await h.cmd('calendar.approve',{id:d.id,revision:d.revision})}
  let b=(await h.accessState()).bookings.find(b=>b.uid==='OTA-512');assert.equal(b.lifecycle.history.length,2)
  await h.cmd('booking.details',{id:b.id,revision:b.revision,guestName:'Megan Ortiz',guestEmail:'megan@stay.example'})
  await h.cmd('booking.details',{id:b.id,revision:b.revision,guestName:'Concurrent change'},h.owner,409)
  b=(await h.accessState()).bookings.find(b=>b.uid==='OTA-512')
  await h.cmd('reservation.amend',{id:b.id,revision:b.revision,propertyId:p.id,start:day(4),end:day(6),guestName:'Megan Ortiz',guestEmail:'megan@stay.example',reason:'Guest shortened the stay by phone'})
  const source=await h.cmd('calendar.prepare',{propertyId:p.id,channel:'airbnb',calendar:feed(day(8))});await h.cmd('calendar.approve',{id:source.id,revision:source.revision})
  b=(await h.accessState()).bookings.find(b=>b.uid==='OTA-512');assert.equal(b.end,day(6));assert.equal(b.lifecycle.sourceConflict.end,day(8))
  await h.cmd('reservation.reconcile',{id:b.id,revision:b.revision,resolution:'source'})
  b=(await h.accessState()).bookings.find(b=>b.uid==='OTA-512');assert.equal(b.end,day(8));assert.equal(b.lifecycle.sourceConflict,undefined)
  const no=await h.cmd('reservation.create',{propertyId:p.id,method:'manual',channel:'direct',sourceId:'NO-SHOW-1',guestName:'Chris Lee',start:day(-2),end:day(-1),rentCents:40000,policyName:'Full no-show charge',retainedBps:0,noShowBps:10000})
  await h.cmd('reservation.end',{id:no.id,revision:no.revision,outcome:'no_show',reason:'Guest did not arrive; host confirmed'})
  b=(await h.accessState()).bookings.find(row=>row.id===no.id);assert.equal(b.lifecycle.outcome,'no_show');assert.equal(b.lifecycle.settledChargeCents,40000)
 }finally{await h.close()}
})


test('RES-005: staff assign one free physical room for the entire stay',async()=>{
 const h=await harness({now:'2026-10-26T12:00:00Z'})
 try{
  const {rooms}=await import('./capacity-support.mjs')
  const whole=await h.cmd('property.save',{name:'Harbor House',ownerName:'Morgan',ownerEmail:'morgan@stay.example',commissionBps:2000})
  const {a,b,profile}=await rooms(h,whole)
  const people=await h.send('/app/people',undefined,h.owner)
  assert.match(people.text,/Let staff book any one of these rooms/)
  const settings=(await h.state()).homeSettings.find(row=>row.propertyId===whole.id)
  const post=(name,page,fields)=>h.mf.dispatchFetch(h.origin+`/app/action?name=${name}&returnTo=/app/${page}`,{
   method:'POST',headers:{origin:h.origin,cookie:h.owner},body:new URLSearchParams(fields),
  })
  const configured=await post('property.profile','people',[
   ['propertyId',whole.id],['revision',profile.revision],['homeRevision',settings.revision],
   ['inventoryUnits',a.id],['inventoryUnits',b.id],['roomPool','true'],
  ])
  assert.equal(configured.status,200)
  assert.equal((await h.state()).propertyProfiles.find(row=>row.propertyId===whole.id).roomPool,true)
  const form=await h.send('/app/reservations',undefined,h.owner)
  assert.match(form.text,/Harbor House \(room pool available\)/)
  assert.match(form.text,/Assign any free room from the selected home’s pool/)

  const block=(propertyId,start,end)=>h.cmd('reservation.request',{propertyId,kind:'block',note:'Maintenance',start,end})
  const input={propertyId:whole.id,roomAssignment:'automatic',method:'phone',channel:'direct',sourceId:'POOL-1',guestName:'Rae Guest',start:'2026-12-10',end:'2026-12-13',rentDollars:'420',policyName:'Reviewed phone terms',retainedPercent:'0',noShowPercent:'100'}
  assert.equal((await block(a.id,'2026-12-11','2026-12-12')).status,'accepted')
  const formResult=await post('reservation.create','reservations',Object.entries(input))
  assert.equal(formResult.status,200)
  const resultText=await formResult.text()
  assert.match(resultText,/Reservation saved in Room B/)
  assert.match(resultText,/Rae Guest · Room B \(assigned room\)/)
  let state=await h.state()
  const assigned=state.bookings.find(row=>row.lifecycle?.sourceId==='POOL-1')
  assert.deepEqual([assigned.propertyId,assigned.start,assigned.end],[b.id,input.start,input.end])
  assert.equal(assigned.lifecycle.history[0].autoAssignedRoom,true)
  assert.equal(state.turnovers.find(row=>row.bookingId===assigned.id).propertyId,b.id)
  await h.restart()
  const detail=await h.send('/app/calendar?from=2026-12-01&reservation='+assigned.id,undefined,h.owner)
  assert.match(detail.text,/<dt>Assigned room<\/dt><dd>Room B<\/dd>/)

  const wholeHold=await block(whole.id,'2026-12-17','2026-12-19')
  assert.equal(wholeHold.status,'accepted')
  const refused=await h.cmd('reservation.create',{...input,sourceId:'POOL-WHOLE',start:'2026-12-18',end:'2026-12-20'},h.owner,409)
  assert.match(refused.error,/No room in this pool is available for the entire stay/)

  assert.equal((await block(a.id,'2026-12-21','2026-12-22')).status,'accepted')
  assert.equal((await block(b.id,'2026-12-22','2026-12-23')).status,'accepted')
  const split=await h.cmd('reservation.request',{...input,start:'2026-12-21',end:'2026-12-23'})
  assert.equal(split.status,'declined','a free room on each night does not permit a room switch')
  const request=await h.cmd('reservation.request',{...input,start:'2026-12-22',end:'2026-12-23'})
  assert.equal(request.status,'accepted','checkout is exclusive')
  assert.equal(request.propertyId,a.id)

  assert.equal((await block(a.id,'2026-12-27','2026-12-29')).status,'accepted')
  const lastRoom={...input,start:'2026-12-27',end:'2026-12-29'}
  const scoped=await h.cmd('member.save',{name:'Room A staff',email:'staff@stay.example',pmsRole:'reservation',propertyIds:[whole.id,a.id],actions:['reservations:read','reservation.create'],active:true})
  await h.cmd('member.invite',{id:scoped.id})
  const session=await h.signIn(scoped.email)
  await h.cmd('reservation.create',{...lastRoom,sourceId:'POOL-SCOPED'},session,409)
  const race=await Promise.all(['POOL-RACE-1','POOL-RACE-2'].map(sourceId=>
   h.send('/api/cabin/command',{name:'reservation.create',input:{...lastRoom,sourceId}},h.owner)))
  assert.deepEqual(race.map(response=>response.status).sort(),[200,409],race.map(response=>response.text).join('\n'))
  state=await h.state()
  const winners=state.bookings.filter(row=>row.lifecycle?.sourceId.startsWith('POOL-RACE-'))
  assert.equal(winners.length,1)
  assert.equal(winners[0].propertyId,b.id)
 }finally{await h.close()}
})

test('RES-006: issued quotes retain revisions, reserve until expiry and convert once with current price and inventory',async()=>{
 const {quoteHarness,quoteDay}=await import('./quotes-support.mjs'),h=await quoteHarness()
 try{
  const cleaner=await h.person('QuoteCleaner'),manager=await h.person('QuoteManager','manager')
  await h.cmd('quote.issue',h.input,cleaner.cookie,403)
  let q=await h.cmd('quote.issue',h.input,manager.cookie),path=await h.link(q)
  const page=await h.send(path);assert.equal(page.status,200,page.text);assert.match(page.text,/\$58[,.]300|\$583\.00/);assert.match(page.text,/50% cancellation/);assert.match(page.text,/3 guests/)
  const old=q.revision
  assert.equal((await h.send('/book/harbor-house/quote',h.input)).status,409,'quote inventory hold closes public search')
  q=await h.cmd('quote.revise',{id:q.id,revision:q.revision,...h.input,guests:2})
  await h.cmd('quote.revise',{id:q.id,revision:old,...h.input},h.owner,409)
  assert.equal((await h.accept(q,path,{staffQuoteRevision:old})).status,409);assert.equal(h.creates,0)
  assert.equal(q.versions.length,2);assert.equal(q.versions[0].price.totalCents,58300);assert.equal(q.versions[1].price.totalCents,55000)
  assert.doesNotMatch((await h.send('/api/cabin/state',undefined,h.owner)).text,new RegExp(path.split('/').at(-1)))
  assert.equal((await h.send('/api/cabin/quotes/'+q.id+'/link',undefined,cleaner.cookie)).status,403)
  await h.restart()
  const responses=await Promise.all([h.accept(q,path,{guests:2}),h.accept(q,path,{guests:2})]);assert.equal(responses.filter(r=>r.status===200).length>=1,true,responses.map(r=>r.text).join(' '));assert.ok(responses.every(r=>[200,303,409].includes(r.status)));assert.equal(h.creates,1)
  const first=responses.find(r=>r.status===200).value
  assert.equal((await h.accept(q,path,{guests:2})).status,303,'repeated acceptance returns the same private booking')
  h.pay();const refresh=await h.send('/book/stay/'+first.token+'/refresh',{});assert.equal(refresh.value.stay.phase,'confirmed',refresh.text)
  const state=await h.state(),result=state.staffQuotes.find(r=>r.id===q.id),b=state.bookings.find(b=>b.id===result.bookingId)
  assert.equal(result.status,'accepted');assert.equal(result.acceptedRevision,q.revision);assert.equal(state.bookings.filter(b=>b.kind==='stay'&&b.status==='confirmed').length,1);assert.equal(b.guestName,h.input.guestName);assert.equal(state.direct.stays[0].quote.totalCents,55000);assert.equal(state.direct.stays[0].signature.name,h.input.guestName)
  let expired=await h.cmd('quote.issue',{...h.input,start:quoteDay(25),end:quoteDay(28)}),expiredPath=await h.link(expired)
  expired=await h.cmd('quote.expire',{id:expired.id,revision:expired.revision});assert.equal((await h.send(expiredPath)).status,409);assert.equal((await h.send('/book/harbor-house/quote',{start:quoteDay(25),end:quoteDay(28),guests:2})).status,200)
  const timed=await h.cmd('quote.issue',{...h.input,start:quoteDay(35),end:quoteDay(38),expiresAt:new Date(Date.now()+1500).toISOString()});const timedPath=await h.link(timed);await new Promise(r=>setTimeout(r,1600));await (await h.mf.getWorker()).scheduled({cron:'*/5 * * * *'});assert.equal((await h.send(timedPath)).status,409);assert.equal((await h.state()).bookings.find(b=>b.id===timed.holdBookingId).status,'cancelled')
  let rate=await h.cmd('quote.issue',{...h.input,start:quoteDay(45),end:quoteDay(48),hold:false}),ratePath=await h.link(rate)
  const changed=await h.cmd('direct.configure',{...h.cfg,revision:h.home.revision,nightlyCents:16000})
  assert.equal((await h.send(ratePath)).status,409);assert.equal((await h.accept(rate,ratePath)).status,409);assert.equal(h.creates,1,'changed terms never create an obsolete Stripe charge')
  rate=await h.cmd('quote.revise',{...h.input,start:quoteDay(45),end:quoteDay(48),hold:false,id:rate.id,revision:rate.revision})
  await h.cmd('reservation.request',{propertyId:h.p.id,channel:'direct',start:quoteDay(45),end:quoteDay(48),guestName:'Rival guest'})
  assert.equal((await h.send(ratePath)).status,409);assert.equal((await h.accept(rate,ratePath,{start:quoteDay(45),end:quoteDay(48),homeRevision:changed.revision})).status,409);assert.equal(h.creates,1)
  const {erase}=await import('./privacy-flow.mjs'),latest=(await h.state()).bookings.find(row=>row.id===b.id)
  await erase(h,{entity:'guest',id:latest.id,revision:latest.revision})
  assert.equal((await h.send(path)).status,404,'erasure revokes the quote and resulting booking capabilities')
  assert.doesNotMatch(JSON.stringify((await h.state()).staffQuotes),/alex@stay\.example|Alex Rivera/)
 }finally{await h.close()}
})

test('source inquiries require exact reviewed identity, deduplicate replay and leave inventory and channel outcomes unchanged',async()=>{
 const {inquirySource,sourceInquiry,inquiryClock}=await import('./inquiries-support.mjs'),h=await harness({now:inquiryClock})
 try{
  const source=await inquirySource(h)
  await source.read();let s=await h.state(),q=s.inquiries[0]
  assert.equal(q.status,'needs_review');assert.equal(s.messages.length,0);assert.equal(s.bookings.length,0)
  await source.review(q,h.owner,409);await source.settings()
  await source.review(q,source.cleaner.cookie,403);await source.review(q,source.manager.cookie,403)
  await source.review(q,h.owner,409,'Same guest name is not source identity')
  await source.read([{...sourceInquiry,threadId:'synthetic-cabin-other-thread'}],'needs_you')
  await source.read([sourceInquiry,{...sourceInquiry,reservationId:'synthetic-cabin-4',guestName:'Different guest'}],'needs_you')
  assert.equal((await h.state()).inquiries.length,1)
  await h.cmd('channelAgent.disconnect',{id:source.profile.id});await source.review(q,h.owner,409)
  assert.equal((await h.state()).messages.length,0,'revoked channel authority cannot create a native inquiry thread')
  await source.connect();await source.review(q,h.owner,409)
  await source.read();q=(await h.state()).inquiries[0]
  await source.review(q);await source.read();await h.restart();await source.read()
  s=await h.state();q=s.inquiries[0]
  assert.equal(s.inquiries.length,1);assert.equal(s.messages.filter(m=>m.direction==='in').length,1)
  assert.equal(q.status,'inquiry');assert.equal(q.quoteCents,58325);assert.equal(q.guests,3);assert.equal(q.deadline,sourceInquiry.deadline);assert.ok(q.threadId)
  assert.equal(s.bookings.length,0);assert.equal(s.requests.length,0);assert.equal(s.codes.length,0);assert.equal(s.turnovers.length,0)
  const outsiderHome=await h.cmd('property.save',{name:'Synthetic other cabin',ownerName:'Synthetic other owner',ownerEmail:h.auth.OWNER_EMAIL,commissionBps:1500})
  const currentManager=(await h.state()).members.find(m=>m.id===source.manager.id)
  const scoped=await h.cmd('member.save',{id:currentManager.id,revision:currentManager.revision,name:'Synthetic scoped service',email:source.manager.email,pmsRole:'guest_service',propertyIds:[source.p.id],actions:['inbox:read','reservations:read'],active:true})
  const scopedCookie=await h.signIn(scoped.email)
  assert.equal((await h.state(scopedCookie)).inquiries[0].quoteCents,58325,'permitted reservation staff can read the retained USD quote')
  const latestScope=(await h.state()).members.find(m=>m.id===scoped.id)
  await h.cmd('member.save',{id:latestScope.id,revision:latestScope.revision,name:latestScope.name,email:latestScope.email,pmsRole:'guest_service',propertyIds:[outsiderHome.id],actions:['inbox:read','reservations:read'],active:true})
  assert.equal((await h.state(await h.signIn(latestScope.email))).inquiries.length,0,'another home cannot read inquiry identity or price')
  await source.read([{...sourceInquiry,reservationId:'synthetic-cabin-related-inquiry'}])
  assert.equal((await h.state()).inquiries.length,2)
  await h.cmd('channelAgent.disconnect',{id:source.profile.id});await h.cmd('inquiry.erase',{id:q.id,revision:q.revision,confirm:'yes'})
  await source.connect();await source.read(undefined,'needs_you');await source.read([{...sourceInquiry,status:'confirmed'}],'needs_you');await source.read([{...sourceInquiry,reservationId:'synthetic-cabin-new-inquiry'}],'needs_you')
  s=await h.state();assert.ok(s.inquiries.every(q=>q.status==='erased'),'erasure covers the entire reviewed source conversation');assert.ok(s.privacy.receipts.some(r=>r.entity==='inquiry'));assert.ok(s.messages.every(m=>m.status==='discarded'));assert.equal((await h.db.prepare("SELECT COUNT(*) n FROM cb_records WHERE kind='channelAgentEvidence'").first()).n,0,'erasure withdraws source screenshots');assert.doesNotMatch(JSON.stringify(s.inquiries),/Synthetic guest|May we stay/)
  assert.equal((await h.send('/app/reservations',undefined,source.cleaner.cookie)).status,403)
  const {inquiryErasureJourney}=await import('./inquiries-support.mjs');await inquiryErasureJourney()
 }finally{await h.close()}
})
