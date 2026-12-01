import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {harness} from './harness.mjs'

// PROPERTY-001: property content and immutable effective management terms through product doors.
test('PROPERTY-001: two units retain their content and original stay allocations after an agreement amendment',async()=>{
 // Keep the fixed stays current and December quotes in the future across DST.
 const h=await harness({now:'2026-10-31T12:00:00Z'})
 try{
  const photo=(await readFile('tests/fixtures/checklist.png')).toString('base64')
  const p=await h.cmd('property.save',{name:'Lake Loft · North',ownerName:'Karen Ortiz',ownerEmail:'karen@stay.example',commissionBps:2000})
  const second=await h.cmd('property.save',{name:'Desert Casita',ownerName:'Morgan Lee',ownerEmail:'morgan@stay.example',commissionBps:1500})
  const profile=await h.cmd('property.profile',{propertyId:p.id,buildingName:'Lake House',unitName:'North loft',address:'20 Lake Street, Ithaca, NY',timeZone:'America/New_York',checkInTime:'16:00',checkOutTime:'10:00',occupancyLimit:4,amenities:['Lake access','Wi-Fi'],houseRules:'Quiet after 10 pm.',emergencyName:'Dale Reed',emergencyPhone:'+1 607 555 0101',listingIds:{airbnb:'HM-NORTH',vrbo:'VR-NORTH','booking.com':'BK-NORTH'},photos:[{photo,mimeType:'image/png'}]})
  await h.cmd('property.profile',{propertyId:second.id,address:'31 Mesa Road, Tucson, AZ',timeZone:'America/Phoenix',checkInTime:'15:00',checkOutTime:'11:00',occupancyLimit:2,amenities:['Patio']})
  assert.equal((await h.send('/api/cabin/photos/'+profile.photos[0].id,undefined,h.owner)).status,200)
  const request=await h.cmd('reservation.request',{propertyId:p.id,channel:'airbnb',start:'2026-11-01',end:'2026-11-04',guestName:'Megan Ortiz'})
  const original=(await h.state()).bookings.find(b=>b.id===request.bookingId).managementTerms
  await h.cmd('property.terms',{propertyId:p.id,propertyRevision:p.revision,effectiveFrom:'2026-10-20',ownerName:'Karen Ortiz',ownerEmail:'karen@stay.example',commissionBps:2500,terms:'25% of gross rent; approved repairs separately.'})
  assert.deepEqual((await h.state()).bookings.find(b=>b.id===request.bookingId).managementTerms,original)
  const newer=await h.cmd('reservation.request',{propertyId:p.id,channel:'airbnb',start:'2026-11-08',end:'2026-11-11',guestName:'Luis Chen'})
  const current=(await h.state()).bookings.find(b=>b.id===newer.bookingId).managementTerms
  assert.equal(current.commissionBps,2500)
  await h.cmd('ledger.configure',{propertyId:p.id,legalEntity:'Lake House LLC'})
  for(const [r,start] of [[request,'11/01/2026'],[newer,'11/08/2026']]){
   const b=(await h.state()).bookings.find(b=>b.id===r.bookingId)
   await h.cmd('payout.import',{propertyId:p.id,source:'airbnb',csv:`Date,Type,Confirmation code,Start date,Nights,Currency,Gross earnings,Host service fee,Amount,Payout ID\n11/15/2026,Reservation,${b.uid},${start},3,USD,1000.00,30.00,970.00,${b.id}\n`})
  }
  const statement=await h.cmd('statement.prepare',{propertyId:p.id,month:'2026-11'})
  assert.equal(statement.managementFeeCents,45000)
  assert.deepEqual(statement.lines.filter(l=>l.category==='gross').map(l=>l.commissionBps),[2000,2500])
  assert.equal((await h.state()).ledger.journals[0].ownerKey,createHash('sha256').update('karen@stay.example').digest('hex'))
  await h.cmd('direct.configure',{propertyId:p.id,enabled:true,slug:'north-loft',description:'Lake access and a sunny loft.',nightlyCents:18000,cleaningCents:5000,extraGuestCents:0,includedGuests:2,maxGuests:6,minNights:1,maxNights:30,minGapNights:0,depositCents:0,releaseHours:0,taxLabel:'',taxBps:0,countyTaxLabel:'',countyTaxBps:0,agreement:'Quiet hours after 10 pm.',requireIdentity:false})
  const q=await h.send('/book/north-loft/quote',{start:'2026-12-01',end:'2026-12-04',guests:2})
  assert.equal(q.status,200,q.text);assert.equal(q.value.quote.managementVersion,current.id)
  assert.equal((await h.send('/book/north-loft/quote',{start:'2026-12-01',end:'2026-12-04',guests:5})).status,400)
  const page=await h.send('/app/people',undefined,h.owner);assert.ok(page.text.includes('North loft')&&page.text.includes('America/Phoenix'))
  assert.doesNotMatch(page.text, /name="registerReference"/)
  const csv = await h.send('/api/cabin/properties.csv?q=desert', undefined, h.owner)
  assert.equal(csv.status, 200)
  assert.match(csv.text, /"Desert Casita"/)
  assert.doesNotMatch(csv.text, /Lake Loft|Cost center/)
  await h.cmd('property.profile',{...profile,photos:[],homeRevision:'wrong',address:'Edited address'},h.owner,409)
  const cleaner=await h.person('Ana')
  await h.cmd('property.terms',{propertyId:p.id},cleaner.cookie,403)
  assert.equal((await h.send('/api/cabin/photos/'+profile.photos[0].id,undefined,cleaner.cookie)).status,404)
 }finally{await h.close()}
})

test('Atlas config applies branding, the property reference and the handover photo default', async () => {
 const h = await harness({ editionExample: 'examples/atlas-robotics', now: '2026-10-31T12:00:00Z' })
 try {
  const form = { name: 'West Loop Deployment Flat', ownerName: 'Atlas Field Operations', ownerEmail: 'field-ops@atlas-robotics.example', commissionPercent: '0', registerReference: ' US-MW-042 ' }
  const created = await h.mf.dispatchFetch(h.origin + '/app/action?name=property.save&returnTo=/app/people', {
   method: 'POST', headers: { origin: h.origin, cookie: h.owner }, body: new URLSearchParams(form),
  })
  assert.equal(created.status, 200)
  const html = await created.text()
  assert.match(html, /Atlas Robotics/)
  assert.match(html, /--rer-brand-accent:#2944A0/)
  assert.match(html, /Track furnished apartments for field engineers/)
  assert.match(html, /Field housing for Atlas deployment teams\./)
  assert.match(html, /name="registerReference"/)
  assert.match(html, /Cost center: US-MW-042/)
  const [flat] = (await h.state()).properties
  assert.equal(flat.registerReference, 'US-MW-042')
  const other = await h.cmd('property.save', {
   name: 'North Side Flat', ownerName: form.ownerName, ownerEmail: form.ownerEmail,
   commissionBps: 0, registerReference: '=1+2',
  })
  const updated = await h.cmd('property.save', {
   id: flat.id, revision: flat.revision, name: flat.name, ownerName: flat.ownerName,
   ownerEmail: flat.ownerEmail, commissionBps: 0,
  })
  assert.equal(updated.registerReference, flat.registerReference)
  const invalid = await h.cmd('property.save', { ...updated, registerReference: 'x'.repeat(81) }, h.owner, 400)
  assert.match(invalid.error, /Cost center/)

  const search = await h.send('/app/people?q=us-mw-042', undefined, h.owner)
  assert.match(search.text, /<h3>West Loop Deployment Flat<\/h3>/)
  assert.doesNotMatch(search.text, /<h3>North Side Flat<\/h3>/)
  assert.match(search.text, /href="\/api\/cabin\/properties.csv\?q=us-mw-042"/)
  const result = await h.send('/api/cabin/properties.csv?q=us-mw-042', undefined, h.owner)
  assert.equal(result.status, 200)
  assert.equal(result.headers.get('content-type'), 'text/csv; charset=utf-8')
  assert.match(result.text, /"Register reference"\r\n.*"West Loop Deployment Flat".*"US-MW-042"/)
  assert.doesNotMatch(result.text, /North Side Flat/)
  assert.match((await h.send('/api/cabin/properties.csv', undefined, h.owner)).text, /"'=1\+2"/)
  assert.equal((await h.send('/api/cabin/properties.csv')).status, 401)

  const manager = await h.person('Mira', 'manager')
  const grant = await h.cmd('member.save', {
   ...manager, pmsRole: 'manager', propertyIds: [other.id], actions: ['owners:read', 'finance:read'],
  })
  const scoped = await h.signIn(manager.email)
  const scopedCsv = await h.send('/api/cabin/properties.csv', undefined, scoped)
  assert.equal(scopedCsv.status, 200)
  assert.match(scopedCsv.text, /North Side Flat.*"0","'=1\+2"/)
  assert.doesNotMatch(scopedCsv.text, /West Loop Deployment Flat|US-MW-042/)
  await h.cmd('member.save', {
   ...grant, pmsRole: 'manager', propertyIds: [other.id], actions: ['owners:read'],
  })
  assert.equal((await h.send('/api/cabin/properties.csv', undefined, scoped)).status, 403)
  const registerOnly = await h.signIn(manager.email)
  assert.equal((await h.send('/api/cabin/properties.csv', undefined, registerOnly)).status, 403)
  const scopedPage = await h.send('/app/people', undefined, registerOnly)
  assert.equal(scopedPage.status, 200)
  assert.match(scopedPage.text, /Cost center: =1\+2/)
  assert.doesNotMatch(scopedPage.text, /Download property CSV|Management commission:|US-MW-042/)

  const cleaner = await h.person('Robyn')
  assert.equal((await h.send('/api/cabin/properties.csv', undefined, cleaner.cookie)).status, 403)
  const home = { propertyId: flat.id, address: '18 Lake Street, Chicago, IL', timeZone: 'America/Chicago', cleanerId: cleaner.id, checklist: ['Check kitchen and entry'] }
  const settings = await h.cmd('home.settings', home)
  assert.equal(settings.photosRequired, 3)
  const saved = await h.cmd('home.settings', { ...home, revision: settings.revision, photosRequired: 2 })
  assert.equal((await h.cmd('home.settings', { ...home, revision: saved.revision })).photosRequired, 2)
  const booking = await h.cmd('reservation.request', {
   propertyId: other.id, channel: 'direct', guestName: 'Deployment engineer', start: '2026-11-01', end: '2026-11-04',
  })
  const turnover = (await h.state()).turnovers.find(job => job.bookingId === booking.bookingId)
  assert.equal(turnover.photosRequired, 3)
 } finally {
  await h.close()
 }
})
