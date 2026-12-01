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

test('MIGRATE-005: owners map Lodgify CSVs, approve exact previews and reconcile replay-safe calendar and balances', async () => {
 const h = await harness({ now: '2026-10-17T12:00:00Z' })
 try {
  const names = ['reservations.csv', 'listings.csv', 'opening.csv', 'cabin-cutover-lodgify.csv']
  const files = await Promise.all(names.map(async name => ({ name, text: await readFile(`tests/fixtures/movein/lodgify/${name}`, 'utf8') })))
  const mappings = [
   { file: 'reservations.csv', kind: 'reservations', dateOrder: 'dmy', columns: {
    'Reservation ID': 'Id', 'Reservation type': 'Type', 'Channel': 'Source', 'Channel detail': 'SourceText',
    'Guest name': 'Name', 'Guest email': 'Contact email', 'Guest phone': 'Phone', 'Arrival': 'DateArrival',
    'Departure': 'DateDeparture', 'Listing ID': 'House_Id', 'Listing name': 'HouseName', 'Status': 'Status',
   } },
   { file: 'listings.csv', kind: 'listings', columns: {
    'Listing ID': 'Rental number', 'Listing name': 'Rental label', 'Owner name': 'Managed by',
    'Owner email': 'Owner inbox', 'Commission percent': 'Management rate',
   } },
   { file: 'opening.csv', kind: 'balances', columns: {
    'Balance ID': 'Cutover reference', 'Listing ID': 'Rental number', 'Owner email': 'Payee',
    'Opening balance': 'Unpaid at cutover', 'Currency': 'Currency', 'As of': 'Statement cutoff',
   } },
  ]
  const input = { provider: 'lodgify', asOf: '2026-10-17', files, mappings }
  const postFiles = async (name, cookie, withMappings = false) => {
   const form = new FormData()
   for (const file of files) form.append('sourceFiles', new File([file.text], file.name, { type: 'text/csv' }))
   if (withMappings) {
    form.set('provider', input.provider)
    form.set('asOf', input.asOf)
    form.set('mappings', JSON.stringify(mappings))
   }
   const encoded = new Response(form)
   return h.mf.dispatchFetch(`${h.origin}/app/action?name=${name}&returnTo=/app/import`, {
    method: 'POST', headers: { origin: h.origin, cookie, 'content-type': encoded.headers.get('content-type') },
    body: new Uint8Array(await encoded.arrayBuffer()),
   })
  }

  const page = await h.send('/app/import', undefined, h.owner)
  assert.equal(page.status, 200)
  assert.match(page.text, /Map CSV columns/)
  assert.match(page.text, /Preview Lodgify import/)
  assert.equal((await postFiles('import.provider.columns', '')).status, 401)
  const manager = await h.person('MoveInManager', 'manager')
  assert.equal((await postFiles('import.provider.columns', manager.cookie)).status, 403)
  await h.cmd('import.provider.preview', input, manager.cookie, 403)
  const headings = await postFiles('import.provider.columns', h.owner)
  assert.equal(headings.status, 200)
  const columns = await headings.json()
  assert.deepEqual(columns.reports.map(report => report.name), names.slice(0, 3))
  assert.ok(columns.reports[0].columns.includes('Contact email'))
  assert.doesNotMatch(JSON.stringify(columns), /parker@guest\.example/)
  const invalid = structuredClone(input)
  invalid.mappings[0].columns['Guest email'] = 'Missing heading'
  await h.cmd('import.provider.preview', invalid, h.owner, 422)
  assert.equal((await h.state()).importJobs.length, 0)

  const preview = await postFiles('import.provider.preview', h.owner, true)
  assert.equal(preview.status, 200)
  const html = await preview.text()
  assert.match(html, /Lodgify move-in/)
  assert.match(html, /Guest email ← Contact email/)
  assert.match(html, /aria-label="Columns excluded from import"/)
  assert.match(html, /Nights<br>Email/)
  assert.match(html, /Juniper, Lake House/)
  assert.match(html, /parker@guest\.example/)
  assert.doesNotMatch(html, /old@guest\.example/)
  assert.match(html, /Opening owner balances · 2/)
  assert.match(html, /Import accepted records/)
  const state = await h.state()
  const job = state.importJobs.find(job => job.provider === 'lodgify')
  assert.equal(job.status, 'review')
  assert.equal(state.properties.length + state.bookings.length + state.guests.length, 0)
  assert.deepEqual(job.plan.refusals, [])
  assert.deepEqual(job.plan.mappings[0].unmappedColumns, ['Nights', 'Email'])
  assert.deepEqual(job.plan.homes.map(home => home.externalId).sort(), ['009', '010'])
  assert.deepEqual(job.reconciliation.source, { reservations: 3, futureNights: 3, ownerBalanceCents: 127549 })
  assert.ok(job.reconciliation.matched)
  assert.deepEqual((await h.state(manager.cookie)).importJobs, [])
  await h.cmd('import.provider.apply', { id: job.id, fingerprint: job.fingerprint }, manager.cookie, 403)

  const conflicting = structuredClone(input)
  const duplicate = conflicting.files[0].text.split('\n')[1].replace('Parker Finch', 'Conflicting guest').replace(',009,', ',missing,')
  conflicting.files[0].text += duplicate + '\n'
  conflicting.files[1].text += '011,"Juniper, Lake House",,,\n'
  conflicting.files[0].text = conflicting.files[0].text.replace(',009,Cancelled', ',,Cancelled')
  conflicting.files[3].text = conflicting.files[3].text.trimEnd().replaceAll('\n', ',<private note>\n') + ',<private value>\n'
  const conflicts = await h.cmd('import.provider.preview', conflicting)
  assert.deepEqual(conflicts.plan.stays.map(stay => stay.externalId), ['00043'])
  assert.deepEqual(conflicts.plan.guests.map(guest => guest.name), ['Quinn Rowan'])
  assert.equal(conflicts.plan.refusals.filter(row => row.externalId === '00041' && /Duplicate Lodgify reservation ID/.test(row.reason)).length, 2)
  assert.ok(conflicts.plan.refusals.some(row => row.externalId === '00042' && /ambiguous/.test(row.reason)))
  assert.deepEqual(conflicts.plan.mappings.at(-1).unmappedColumns, ['<private note>'])
  assert.doesNotMatch(JSON.stringify(conflicts), /<private value>/)
  const changed = structuredClone(input)
  changed.mappings[0].columns['Guest email'] = 'Email'
  const other = await h.cmd('import.provider.preview', changed)
  assert.notEqual(other.fingerprint, job.fingerprint)
  await h.cmd('import.provider.apply', { id: job.id, fingerprint: other.fingerprint }, h.owner, 409)
  const approval = { id: job.id, fingerprint: job.fingerprint }
  const imported = await h.cmd('import.provider.apply', approval)
  assert.deepEqual(imported.reconciliation.destination, job.reconciliation.source)
  assert.deepEqual((await h.db.prepare('SELECT source_id, amount_cents FROM cb_opening_balances ORDER BY source_id').all()).results, [
   { source_id: 'owner-009-20261017', amount_cents: 140053 },
   { source_id: 'owner-010-20261017', amount_cents: -12504 },
  ])
  const saved = await h.accessState()
  const stay = saved.bookings.find(booking => booking.guestName === 'Parker Finch')
  assert.ok(!saved.scheduled.some(message => saved.bookings.some(booking => booking.id === message.bookingId)))
  assert.equal(stay.channel, 'airbnb')
  assert.equal(stay.start, '2026-11-08')
  assert.equal(stay.guestEmail, 'parker@guest.example')
  const calendar = await h.send('/app/calendar?from=2026-11-08&days=7', undefined, h.owner)
  assert.equal(calendar.status, 200)
  assert.match(calendar.text, /Parker Finch/)
  const overlap = await h.cmd('reservation.request', {
   propertyId: stay.propertyId, channel: 'direct', start: '2026-11-09', end: '2026-11-10', guestName: 'Test overlap',
  })
  assert.equal(overlap.status, 'declined')
  const signed = await h.cmd('import.provider.signoff', { ...approval, confirm: 'yes' })
  assert.equal(signed.status, 'signed-off')

  await h.cmd('import.provider.apply', approval, h.owner, 409)
  await h.cmd('import.provider.apply', { id: other.id, fingerprint: other.fingerprint }, h.owner, 409)
  const replay = await h.cmd('import.provider.preview', input)
  for (const family of ['homes', 'stays', 'guests', 'balances']) assert.deepEqual(replay.plan[family], [], family)
  assert.match(replay.plan.refusals[0].reason, /already exists/)
  await h.cmd('import.provider.apply', { id: replay.id, fingerprint: replay.fingerprint }, h.owner, 409)
  const afterReplay = await h.state()
  assert.deepEqual(afterReplay.bookings.map(booking => booking.id), saved.bookings.map(booking => booking.id))
  assert.equal(afterReplay.properties.length, 2)
  assert.equal(afterReplay.guests.length, 3)
  assert.equal((await h.db.prepare('SELECT COUNT(*) AS n FROM cb_movein_guests').first()).n, 3)
  assert.equal((await h.db.prepare('SELECT COUNT(*) AS n FROM cb_opening_balances').first()).n, 2)

  const reassigned = { ...input, files: files.map(file => ({ ...file, text: file.text.replaceAll(',009,', ',011,').replace(/^009,/m, '011,') })) }
  const repeatedSourceIds = await h.cmd('import.provider.preview', reassigned)
  assert.deepEqual(repeatedSourceIds.plan.homes.map(home => home.externalId), ['011'])
  assert.deepEqual(repeatedSourceIds.plan.stays, [])
  assert.deepEqual(repeatedSourceIds.plan.guests, [])
  assert.deepEqual(repeatedSourceIds.plan.balances, [])
  assert.ok(repeatedSourceIds.plan.refusals.some(row => row.externalId === '00041' && /already exists/.test(row.reason)))
  assert.ok(repeatedSourceIds.plan.refusals.some(row => row.externalId === 'owner-009-20261017' && /already exists/.test(row.reason)))
  await h.restart()
  assert.ok(!(await h.state()).scheduled.some(message => message.bookingId === stay.id))
  const inbox = await h.send('/app/inbox', undefined, h.owner)
  assert.ok(inbox.text.includes('Checkout reminder · off'))
  await h.cmd('inbox.lifecycle', { propertyId: stay.propertyId, revision: '', managerEmail: 'manager@stay.example',
   email: true, checkoutEnabled: true })
  assert.ok((await h.state()).scheduled.some(message => message.bookingId === stay.id && message.rule === 'checkout'))
 } finally { await h.close() }
})
