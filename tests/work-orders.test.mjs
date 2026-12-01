import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {harness} from './harness.mjs'

// OPS-004: reports, spend authority, inventory, inspected evidence, owner cost and recurrence.
test('OPS-004: a guest appliance report becomes accepted, approved, inspected work with one owner expense and next visit',async()=>{
 // Keep the fixed November stay current regardless of the host date or DST.
 const h=await harness({now:'2026-10-31T12:00:00Z'})
 try{
  const vendor=await h.person('Dale'),inspector=await h.person('Ana'),manager=await h.person('Morgan','manager'),other=await h.person('Luis')
  const home=await h.cmd('property.save',{name:'Lake Loft',ownerName:'Karen Ortiz',ownerEmail:'karen@stay.example',commissionBps:2000})
  await h.cmd('home.settings',{propertyId:home.id,address:'20 Lake Street, Ithaca, NY',timeZone:'America/New_York',maintenanceId:vendor.id,checklist:['Ready']})
  await h.cmd('ledger.configure',{propertyId:home.id,legalEntity:'Lake House LLC'})
  const stay=await h.cmd('reservation.request',{propertyId:home.id,channel:'airbnb',start:'2026-11-01',end:'2026-11-04',guestName:'Megan Ortiz',guestEmail:'synthetic-cabin-1@stay.example'})
  const code=(await h.accessState()).codes.find(c=>c.bookingId===stay.bookingId&&c.holder==='guest'),bytes=await readFile('tests/fixtures/checklist.png'),photo={photo:bytes.toString('base64'),mimeType:'image/png'}
  const guestCookie=await h.verifyGuest(code.link)
  const report=new FormData();report.set('action','maintenance');report.set('title','Dishwasher leaking');report.set('note','Water at the front left corner');report.set('photoFiles',new File([bytes],'dishwasher.png',{type:'image/png'}))
  const response=await fetch(h.origin+'/stay/'+code.link,{method:'POST',headers:{origin:h.origin,cookie:guestCookie},body:report,redirect:'manual'})
  assert.equal(response.status,303,await response.text())
  let task=(await h.accessState()).tasks.find(t=>t.title==='Dishwasher leaking')
  assert.equal(task.assigneeId,vendor.id);assert.equal(task.photos.length,1)
  assert.equal(task.work.requiresInspection,false);assert.equal(task.work.category,undefined)
  assert.ok((await h.accessState()).notices.some(n=>n.recordId===task.id&&n.status==='sent'))
  const act=async(name,input={},cookie=h.owner,status=200)=>{const result=await h.cmd(name,{id:task.id,revision:task.revision,...input},cookie,status);if(status===200)task=result;return result}
  await act('work.configure',{asset:'Kitchen dishwasher DW-04',priority:'urgent',dueDate:'2026-11-05',checklist:['Replace inlet seal','Run a leak test'],requiresInspection:true,inspectorId:inspector.id,recurrenceDays:30,spendLimitCents:10000,unavailableStart:'2026-11-05',unavailableEnd:'2026-11-07'})
  const blockId=task.work.blockId
  assert.equal((await h.cmd('reservation.request',{propertyId:home.id,channel:'vrbo',start:'2026-11-05',end:'2026-11-06',guestName:'Overlapping request'})).status,'declined')
  await h.cmd('reservation.cancel',{id:blockId,revision:(await h.accessState()).bookings.find(row=>row.id===blockId).revision},h.owner,409)
  await act('work.accept',{},vendor.cookie)
  await h.cmd('task.assign',{id:task.id,revision:task.revision,assigneeId:other.id},h.owner,409)
  await act('work.quote',{description:'Replace seal and test',amountCents:15000,photos:[photo]},vendor.cookie)
  const stale=task.revision
  await act('work.quote',{description:'Replace seal, test and clean',amountCents:15000,photos:[photo]},vendor.cookie)
  await h.cmd('work.approveQuote',{id:task.id,revision:stale},h.owner,409)
  await act('work.approveQuote',{},manager.cookie,403)
  await act('work.approveQuote',{approveOverLimit:true})
  await act('work.invoice',{reference:'DALE-105',amountCents:16000,photos:[photo]},vendor.cookie,400)
  await act('work.invoice',{reference:'DALE-105',amountCents:15000,photos:[photo]},vendor.cookie)
  await act('work.approveInvoice',{},manager.cookie,403)
  await act('work.approveInvoice',{approveOverLimit:true})
  const expense=(await h.accessState()).workExpenses.find(e=>e.taskId===task.id);assert.equal(expense.ownerEmail,'karen@stay.example');assert.equal(expense.amountCents,15000)
  await act('work.complete',{checks:['Replace inlet seal'],note:'Only seal replaced',photos:[photo]},vendor.cookie,400)
  await act('work.complete',{checks:['Replace inlet seal','Run a leak test'],note:'Seal replaced; no leak during cycle',photos:[photo]},vendor.cookie)
  assert.equal(task.status,'open');assert.equal((await h.accessState()).bookings.find(b=>b.id===blockId).status,'confirmed')
  await act('work.inspect',{note:'Vendor cannot self inspect'},vendor.cookie,403)
  await act('work.inspect',{note:'Damp at hose; correct and test again',accepted:false},inspector.cookie)
  assert.equal(task.work.completed,undefined)
  await act('work.complete',{checks:['Replace inlet seal','Run a leak test'],note:'Hose tightened; full cycle stayed dry',photos:[photo]},vendor.cookie)
  await act('work.inspect',{note:'Full cycle inspected, floor and fittings dry'},inspector.cookie)
  assert.equal(task.status,'closed');assert.equal((await h.accessState()).bookings.find(b=>b.id===blockId).status,'cancelled')
  assert.equal((await h.accessState()).tasks.filter(t=>t.work?.recurrenceOf===task.id).length,1)
  await act('work.inspect',{note:'Repeated click'},inspector.cookie,409)
  const ledger=(await h.accessState()).ledger.journals.filter(j=>j.sourceType==='maintenance-expense');assert.equal(ledger.length,1);assert.equal(ledger[0].ownerKey,createHash('sha256').update('karen@stay.example').digest('hex'));assert.equal(ledger[0].lines.reduce((s,l)=>s+l.debitCents-l.creditCents,0),0)
  assert.equal((await h.accessState(other.cookie)).tasks.some(t=>t.id===task.id),false)
  assert.equal((await h.send('/api/cabin/photos/'+task.photos[0].id,undefined,other.cookie)).status,404)
  assert.equal((await h.accessState(inspector.cookie)).workExpenses.length,0)
  assert.equal((await h.accessState(inspector.cookie)).tasks.find(t=>t.id===task.id).work.ownerTerms,undefined)
  const follow=await h.cmd('task.raise',{sourceTaskId:task.id,title:'Cabinet hinge loose',photos:[photo]},inspector.cookie);assert.equal(follow.assigneeId,vendor.id)
 }finally{await h.close()}
})

test('a business config brands the work register, classifies requests and defaults blocking work to inspection', async () => {
 const h = await harness({ installation: 'examples/brightpath-physio', now: '2026-07-21T12:00:00Z', assets: true })
 try {
  const register = await readFile('examples/brightpath-physio/clinics.csv', 'utf8')
  const preview = await h.cmd('import.preview', { csv: register })
  await h.cmd('import.approve', { id: preview.id, fingerprint: preview.fingerprint })
  const { properties } = await h.state()
  assert.equal(properties.length, 4)
  const headingley = properties.find(property => property.name === 'Brightpath Headingley')
  const roundhay = properties.find(property => property.name === 'Brightpath Roundhay')
  const settings = await h.cmd('home.settings', { propertyId: headingley.id, address: 'Headingley, Leeds', checklist: ['Check equipment'] })
  assert.equal(settings.timeZone, 'Europe/London')
  assert.equal((await h.send('/app', undefined, h.owner)).headers.get('location'), '/app/maintenance')
  const page = await h.send('/app/maintenance', undefined, h.owner)
  assert.match(page.text, /Brightpath Physio · Facilities for our four Leeds clinics/)
  assert.match(page.text, /--rer-brand-accent:#13568A/)
  assert.match(page.text, /Equipment category<select name="category"/)
  assert.match((await h.send('/signin')).text, /Brightpath Physio/)

  const title = 'Treatment plinth height control stuck'
  const body = new FormData()
  for (const [name, value] of Object.entries({ propertyId: headingley.id, title, category: 'treatment-equipment', blocking: 'on' })) body.set(name, value)
  const created = await fetch(h.origin + '/app/action?name=task.raise&returnTo=%2Fapp%2Fmaintenance', {
   method: 'POST', headers: { origin: h.origin, cookie: h.owner }, body,
  })
  assert.equal(created.status, 200)
  const createdPage = await created.text()
  assert.ok(createdPage.includes('Equipment category: Treatment equipment'), createdPage.match(/role="alert">([^<]+)/)?.[1])
  let task = (await h.state()).tasks.find(row => row.title === title)
  assert.equal(task.work.category, 'treatment-equipment')
  assert.equal(task.work.inspectorId, 'installation-owner')
  assert.equal(task.work.requiresInspection, true)
  const nonBlocking = await h.cmd('task.raise', { propertyId: headingley.id, title: '=Replace ventilation filter', category: 'building-services' })
  assert.equal(nonBlocking.work.requiresInspection, false)
  await h.cmd('task.raise', { propertyId: headingley.id, title: 'Bad option', category: 'constructor' }, h.owner, 400)
  await h.cmd('task.raise', { propertyId: roundhay.id, title: 'Adjust plinth guard', category: 'treatment-equipment' })
  await h.cmd('task.raise', { propertyId: headingley.id, title: 'Uncategorised legacy-style task' })
  await h.restart()

  const query = '?category=treatment-equipment'
  const filtered = await h.send('/app/maintenance' + query, undefined, h.owner)
  assert.match(filtered.text, /Treatment plinth height control stuck/)
  assert.ok(/1 pm (?:BST|GMT\+1)/.test(filtered.text), 'the register shows the summer time in Leeds')
  assert.doesNotMatch(filtered.text, /Replace ventilation filter|Uncategorised legacy-style task/)
  assert.match(filtered.text, /maintenance\.csv\?category=treatment-equipment/)
  const csv = await h.send('/api/cabin/maintenance.csv' + query, undefined, h.owner)
  assert.equal(csv.status, 200)
  assert.match(csv.headers.get('content-type'), /text\/csv/)
  assert.match(csv.text, /"Clinic","Task","Equipment category"/)
  assert.match(csv.text, /"Brightpath Headingley","Treatment plinth height control stuck","Treatment equipment"/)
  assert.match(csv.text, /Adjust plinth guard/)
  assert.doesNotMatch(csv.text, /Replace ventilation filter/)
  const all = await h.send('/api/cabin/maintenance.csv', undefined, h.owner)
  assert.ok(all.text.includes("\"'=Replace ventilation filter\",\"Building services\""))
  assert.match(all.text, /"Uncategorised legacy-style task",""/)
  assert.equal((await h.send('/api/cabin/maintenance.csv')).status, 401)
  await h.cmd('import.preview', { csv: all.text }, h.owner, 422)

  const localManager = await h.person('Jo', 'manager')
  const grant = { id: localManager.id, revision: localManager.revision, name: localManager.name, email: localManager.email, pmsRole: 'manager', propertyIds: [headingley.id], actions: ['operations:read'], active: true }
  const savedGrant = await h.cmd('member.save', grant)
  const scopedCookie = await h.signIn(localManager.email)
  const scoped = await h.send('/api/cabin/maintenance.csv' + query, undefined, scopedCookie)
  assert.equal(scoped.status, 200)
  assert.match(scoped.text, /Treatment plinth height control stuck/)
  assert.doesNotMatch(scoped.text, /Adjust plinth guard|Brightpath Roundhay/)
  await h.cmd('member.save', { ...grant, revision: savedGrant.revision, actions: ['calendar:read'] })
  const denied = await h.send('/api/cabin/maintenance.csv' + query, undefined, scopedCookie)
  assert.equal(denied.status, 403)
  assert.doesNotMatch(denied.text, /Treatment plinth height control stuck/)

  const cleaner = await h.person('Alex')
  assert.equal((await h.send('/api/cabin/maintenance.csv', undefined, cleaner.cookie)).status, 403)
  await h.cmd('home.settings', { ...settings, cleanerId: cleaner.id })
  const booking = await h.cmd('reservation.request', {
   propertyId: headingley.id, channel: 'direct', kind: 'stay', guestName: 'Sample Guest', start: '2026-07-22', end: '2026-07-24',
  })
  const turnover = (await h.state(cleaner.cookie)).turnovers.find(row => row.bookingId === booking.bookingId)
  const jobs = await h.send('/app/turnovers', undefined, cleaner.cookie)
  assert.match(jobs.text, /Report something broken[\s\S]+Equipment category<select name="category"/)
  const photo = (await readFile('tests/fixtures/checklist.png')).toString('base64')
  const report = await h.cmd('task.raise', {
   turnoverId: turnover.id, title: 'Loose grab rail', category: 'accessibility', photos: [{ photo, mimeType: 'image/png' }],
  }, cleaner.cookie)
  assert.equal(report.work.category, 'accessibility')
  const cleanerRegister = await h.send('/app/maintenance?category=accessibility', undefined, cleaner.cookie)
  assert.match(cleanerRegister.text, /Loose grab rail/)
  assert.match(cleanerRegister.text, /Filter tasks/)
  assert.doesNotMatch(cleanerRegister.text, /Download tasks|Adjust plinth guard/)

  task = await h.cmd('work.accept', { id: task.id, revision: task.revision })
  task = await h.cmd('work.complete', { id: task.id, revision: task.revision, checks: ['Verify repair'], note: 'Height control replaced and tested', photos: [{ photo, mimeType: 'image/png' }] })
  assert.equal(task.status, 'open')
  const manager = await h.person('Sam', 'manager')
  await h.cmd('work.inspect', { id: task.id, revision: task.revision, note: 'Checked', accepted: true }, manager.cookie, 403)
  task = await h.cmd('work.inspect', { id: task.id, revision: task.revision, note: 'Checked full height range', accepted: true })
  assert.equal(task.status, 'closed')
  assert.equal(task.work.category, 'treatment-equipment')
 } finally {
  await h.close()
 }
})
