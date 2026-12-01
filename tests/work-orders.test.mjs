import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {harness} from './harness.mjs'

// OPS-004: reports, spend authority, inventory, inspected evidence, owner cost and recurrence.
test('OPS-004: a guest appliance report becomes accepted, approved, inspected work with one owner expense and next visit',async()=>{
 // Keep the fixed November stay current regardless of the host date or DST.
 const h=await harness({now:'2026-10-31T12:00:00Z',workOrderDefaults:{}})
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
  assert.deepEqual(task.work.checklist,['Verify repair'])
  assert.equal((await h.send('/app/maintenance?format=csv',undefined,vendor.cookie)).status,404)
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
  const follow=await h.cmd('task.raise',{sourceTaskId:task.id,title:'Cabinet hinge loose',serviceReference:'DISABLED',photos:[photo]},inspector.cookie);assert.equal(follow.assigneeId,vendor.id)
  assert.equal(follow.serviceReference,undefined)
 }finally{await h.close()}
})

test('a maintenance grant shows only its assigned jobs and authorized controls', async () => {
 const defaults = JSON.parse(await readFile('examples/fernleaf-field-services/work-orders.json', 'utf8'))
 const h = await harness({ workOrderDefaults: defaults })
 try {
  const property = name => h.cmd('property.save', { name, ownerName: 'Dispatch', ownerEmail: 'dispatch@stay.example', commissionBps: 0 })
  const north = await property('North campus'), east = await property('East campus')
  const email = 'crew-lead@stay.example'
  const lead = await h.cmd('member.save', {
   name: 'Crew lead', email, pmsRole: 'maintenance', propertyIds: [north.id],
   actions: ['operations:read', 'work.accept', 'work.complete'], active: true,
  })
  await h.cmd('member.invite', { id: lead.id })
  const cookie = await h.confirmMail(email)
  const task = await h.cmd('task.raise', { propertyId: north.id, assigneeId: lead.id, title: 'Trim west hedge', serviceReference: 'N-431' })
  const unassigned = await h.cmd('task.raise', { propertyId: north.id, title: 'Clear planter beds', serviceReference: 'N-432' })
  const outside = await h.cmd('task.raise', { propertyId: east.id, assigneeId: lead.id, title: 'Check irrigation', serviceReference: 'E-217' })
  assert.deepEqual(task.work.checklist, defaults.newTaskChecklist)
  const page = await h.send('/app/maintenance', undefined, cookie)
  assert.equal(page.status, 200)
  assert.match(page.text, /Trim west hedge/)
  assert.match(page.text, /Accept work/)
  assert.doesNotMatch(page.text, /Clear planter beds|Check irrigation|Decline work|Report another problem|Assign to/)
  assert.equal((await h.send('/app/statements', undefined, cookie)).status, 403)
  const accept = row => h.cmd('work.accept', { id: row.id, revision: row.revision }, cookie, row.id === task.id ? 200 : 404)
  await accept(unassigned)
  await accept(outside)
  const accepted = await accept(task)
  const current = await h.send('/app/maintenance', undefined, cookie)
  assert.match(current.text, /Complete work with evidence/)
  assert.doesNotMatch(current.text, /Submit a quote/)
  await h.cmd('work.quote', { id: accepted.id, revision: accepted.revision }, cookie, 403)
  const photo = new File([await readFile('tests/fixtures/checklist.png')], 'work.png', { type: 'image/png' })
  const submit = async (name, fields, session = cookie) => {
   const form = new FormData()
   for (const [key, value] of fields) form.append(key, value)
   return fetch(h.origin + '/app/action?returnTo=/app/maintenance&name=' + name, {
    method: 'POST', headers: { origin: h.origin, cookie: session }, body: form,
   })
  }
  assert.match(current.text, /name="completedChecks"/)
  await submit('work.complete', [
   ['id', accepted.id], ['revision', accepted.revision], ['note', 'Site left clear'], ['photoFiles', photo],
   ...defaults.newTaskChecklist.map(check => ['completedChecks', check]),
  ])
  const completed = (await h.state(cookie)).tasks.find(t => t.id === task.id)
  assert.equal(completed.status, 'closed')
  assert.equal(completed.closePhotos.length, 1)
  const csv = path => h.send('/app/maintenance?format=csv&reference=' + path, undefined, cookie)
  assert.equal(completed.serviceReference, 'N-431')
  const filtered = await csv('n-431')
  assert.equal(filtered.status, 200)
  assert.match(filtered.text, /"Trim west hedge","closed","N-431"/)
  assert.doesNotMatch((await csv('')).text, /N-432|E-217/)
  assert.doesNotMatch((await csv('E-217')).text, /Check irrigation/)
  assert.match((await h.send('/app/maintenance?reference=n-431', undefined, cookie)).text, /Trim west hedge/)
  assert.doesNotMatch((await h.send('/app/maintenance?reference=E-217', undefined, cookie)).text, /Trim west hedge|Check irrigation/)

  const reporterEmail = 'inspector@stay.example'
  const reporter = await h.cmd('member.save', {
   name: 'Inspector', email: reporterEmail, pmsRole: 'inspector', propertyIds: [north.id],
   actions: ['operations:read', 'task.raise'], active: true,
  })
  await h.cmd('member.invite', { id: reporter.id })
  const reporterSession = await h.confirmMail(reporterEmail)
  const assign = row => h.cmd('task.assign', { id: row.id, revision: row.revision, assigneeId: reporter.id })
  const northReport = await h.cmd('task.raise', {
   sourceTaskId: (await assign(unassigned)).id, title: 'Check the gate latch', serviceReference: 'N-433',
  }, reporterSession)
  assert.equal(northReport.propertyId, north.id)
  assert.equal(northReport.serviceReference, 'N-433')
  await h.cmd('task.raise', {
   sourceTaskId: (await assign(outside)).id, title: 'Check another gate latch',
  }, reporterSession, 404)

  // A bracket-prefixed single line must remain literal through both work forms.
  const check = '[North gate] Clear the path'
  const currentUnassigned = (await h.state()).tasks.find(t => t.id === unassigned.id)
  const settings = new FormData()
  for (const [key, value] of [['id', currentUnassigned.id], ['revision', currentUnassigned.revision], ['checklistLines', check]]) settings.set(key, value)
  const configured = await h.mf.dispatchFetch(h.origin + '/app/action?returnTo=/app/maintenance&name=work.configure', {
   method: 'POST', headers: { origin: h.origin, cookie: h.owner, 'content-type': 'application/x-www-form-urlencoded' },
   body: new URLSearchParams(settings).toString(),
  })
  assert.equal(configured.status, 200)
  const single = (await h.state()).tasks.find(t => t.id === unassigned.id)
  assert.deepEqual(single.work.checklist, [check])
  const started = await h.cmd('work.accept', { id: single.id, revision: single.revision })
  await submit('work.complete', [
   ['id', started.id], ['revision', started.revision], ['note', 'Gate clear'], ['photoFiles', photo], ['completedChecks', check],
  ], h.owner)
  assert.equal((await h.state()).tasks.find(t => t.id === single.id).status, 'closed')
 } finally {
  await h.close()
 }
})
