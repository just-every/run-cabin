import { homeDay } from './home-calendar.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { harness } from './harness.mjs'
const day = n => homeDay(n, 'America/New_York')
const feed = (start, end) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:shared-id\r\nDTSTART;VALUE=DATE:${start.replaceAll('-', '')}\r\nDTEND;VALUE=DATE:${end.replaceAll('-', '')}\r\nSUMMARY:Reserved - Private guest\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`

test('SYNC-009: independent external calendars retain blocks through failure, assign exceptions and recover on Cron', async () => {
 let mode = 'ok', body = feed(day(10), day(13))
 const h = await harness({outbound: request => new URL(request.url).pathname === '/other.ics' ? new Response(feed(day(20), day(22))) : mode === 'down' ? new Response('Unavailable', {status:503}) : new Response(mode === 'bad' ? 'not a calendar' : body)})
 try {
  const home = await h.cmd('property.save', {name:'Lake Loft',ownerName:'Karen Ortiz',ownerEmail:'karen@stay.example',commissionBps:2000})
  const input = {propertyId:home.id,channel:'ical',name:'Partner calendar',url:'https://calendar.stay.example/home.ics'}
  const first = await h.cmd('channel.connect', input), id = first.connection.id
  assert.equal(first.connection.status, 'ok')
  const other = await h.cmd('channel.connect', {...input,name:'Hipcamp',url:'https://calendar.stay.example/other.ics',intervalMinutes:30})
  assert.notEqual(other.connection.id,id)
  let state = await h.accessState()
  assert.equal(state.bookings.filter(b=>b.status==='confirmed').length,2)
  assert.ok(state.bookings.every(b=>b.kind==='block' && !b.guestName))
  assert.equal(state.turnovers.length,0); assert.equal(state.scheduled.length,0); assert.equal(state.codes.length,0)
  const conflict = await h.cmd('reservation.request',{propertyId:home.id,channel:'direct',guestName:'Megan Ortiz',start:day(11),end:day(12)})
  assert.equal(conflict.status,'declined')
  const publish = await h.cmd('export.publish',{propertyId:home.id})
  const path = `/ical/${publish.token}/all.ics`
  assert.match((await h.send(path,undefined,'')).text,/SUMMARY:Not available/)
  mode='down'; await h.cmd('channel.sync',{id})
  state = await h.accessState(); let connection=state.connections.find(r=>r.id===id)
  assert.equal(connection.status,'stale');assert.ok(connection.exception.assignedTo);assert.equal(connection.exception.resolvedAt,null)
  const exceptionId=connection.exception.id
  const manager=await h.cmd('member.save',{name:'Ana Diaz',email:'ana@stay.example',role:'manager',active:true})
  await h.cmd('channel.assign',{id,assignedTo:manager.id})
  const page = await h.send('/app/channels',undefined,h.owner)
  assert.equal(page.status,200);assert.match(page.text,/Ana Diaz/);assert.match(page.text,/role="alert"/)
  mode='bad';await h.cmd('channel.sync',{id})
  state=await h.accessState();connection=state.connections.find(r=>r.id===id)
  assert.equal(connection.exception.id,exceptionId);assert.equal(connection.exception.assignedTo,manager.id)
  assert.equal(state.bookings.filter(b=>b.status==='confirmed').length,2)
  const revision=connection.revision
  const updated=await h.cmd('channel.update',{id,revision,propertyId:home.id,channel:'ical',name:'Repaired partner',url:input.url,intervalMinutes:45})
  assert.equal(updated.connection.exception.assignedTo,manager.id)
  await h.cmd('channel.update',{id,revision,propertyId:home.id,channel:'ical',name:'Stale edit',url:input.url,intervalMinutes:15},h.owner,409)
  mode='ok';body=feed(day(14),day(16))
  await h.db.prepare("UPDATE cb_records SET data=json_set(data,'$.nextPollAt','2000-01-01T00:00:00.000Z') WHERE kind='connections'").run()
  await (await h.mf.getWorker()).scheduled({cron:'*/5 * * * *'})
  state=await h.accessState();connection=state.connections.find(r=>r.id===id)
  assert.equal(connection.status,'ok');assert.ok(connection.exception.resolvedAt);assert.ok(connection.lastChangeAt);assert.ok(connection.nextPollAt>connection.lastSuccessAt)
  assert.equal(state.bookings.find(b=>b.connectionId===id).start,day(14))
  assert.equal(state.bookings.find(b=>b.connectionId===other.connection.id).start,day(20))
  body='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';await h.cmd('channel.sync',{id})
  assert.equal((await h.accessState()).bookings.find(b=>b.connectionId===id).status,'cancelled')
  await h.cmd('export.publish',{propertyId:home.id})
  assert.equal((await h.send(path,undefined,'')).status,404)
 } finally {await h.close()}
})

test('SYNC-007: a rate-limited calendar keeps its holds across restart and applies the recovered feed once', async () => {
 const start = '2026-10-28T12:00:00.000Z', limitedAt = '2026-10-28T12:15:00.000Z', retryAt = '2026-10-28T12:45:05.000Z'
 const stayDay = offset => homeDay(offset, 'America/New_York', Date.parse(start))
 let body = feed(stayDay(10), stayDay(13)), limited = false, requests = 0
 const recoveryStarted = Promise.withResolvers(), releaseRecovery = Promise.withResolvers()
 const h = await harness({ now: start, outbound: async () => {
  requests++
  if (requests === 3) {
   recoveryStarted.resolve()
   await releaseRecovery.promise
  }
  return limited ? new Response('Rate limited', { status: 429, headers: { 'Retry-After': '1805' } }) : new Response(body)
 } })
 const tick = async () => (await h.mf.getWorker()).scheduled({ cron: '*/5 * * * *' })
 try {
  const home = await h.cmd('property.save', { name: 'Lake Loft', ownerName: 'Karen Ortiz', ownerEmail: 'karen@stay.example', commissionBps: 2000 })
  const input = { propertyId: home.id, channel: 'ical', name: 'Partner calendar', url: 'https://calendar.stay.example/home.ics' }
  const { connection: { id } } = await h.cmd('channel.connect', input)
  const hold = (await h.accessState()).bookings.find(b => b.connectionId === id)
  assert.equal(hold.status, 'confirmed')
  assert.equal(requests, 1)

  limited = true
  await h.restart({ now: limitedAt })
  await tick()
  let state = await h.accessState(), connection = state.connections.find(row => row.id === id)
  assert.equal(requests, 2)
  assert.equal(connection.lastSuccessAt, start)
  assert.equal(connection.nextPollAt, retryAt)
  assert.equal(connection.exception.resolvedAt, null)
  assert.deepEqual(connection.syncHistory.map(a => a.outcome), ['rate_limited', 'synced'])
  assert.equal(connection.syncHistory[0].retryAt, retryAt)

  limited = false
  body = feed(stayDay(14), stayDay(16))
  await h.restart({ now: '2026-10-28T12:45:04.000Z' })
  await tick()
  const manual = await h.cmd('channel.sync', { id })
  assert.equal(manual.deferred, true)
  const saved = await h.cmd('channel.update', { ...input, id, revision: manual.connection.revision, intervalMinutes: 30 })
  assert.equal(saved.deferred, true)
  state = await h.accessState()
  assert.equal(requests, 2)
  assert.deepEqual(state.bookings.filter(b => b.connectionId === id), [hold])
  assert.deepEqual(state.connections.find(row => row.id === id).syncHistory, connection.syncHistory)
  let page = await h.send('/app/channels', undefined, h.owner)
  assert.equal(page.status, 200)
  assert.match(page.text, /Recent sync attempts/)
  assert.match(page.text, /rate limited this sync \(HTTP 429\)/)
  assert.match(page.text, new RegExp(`next retry <time datetime="${retryAt}"`))
  assert.doesNotMatch(page.text, /Recovery confirmed/)

  await h.restart({ now: retryAt })
  const recovery = tick()
  try {
   await Promise.race([recoveryStarted.promise, recovery])
   const overlapping = await h.cmd('channel.sync', { id })
   assert.equal(overlapping.reason, 'in_progress')
   assert.equal(requests, 3)
  } finally {
   releaseRecovery.resolve()
   await recovery
  }
  await tick()
  state = await h.accessState()
  connection = state.connections.find(row => row.id === id)
  assert.equal(requests, 3)
  assert.equal(connection.status, 'ok')
  assert.equal(connection.exception.resolvedAt, retryAt)
  assert.equal(connection.nextPollAt, '2026-10-28T13:15:05.000Z')
  assert.deepEqual(connection.syncHistory.map(a => a.outcome), ['recovered', 'rate_limited', 'synced'])
  assert.deepEqual(connection.syncHistory[0], { at: retryAt, outcome: 'recovered', changes: 1 })
  const recovered = state.bookings.filter(b => b.connectionId === id)
  assert.deepEqual(recovered.map(b => [b.id, b.start, b.end, b.status]), [[hold.id, stayDay(14), stayDay(16), 'confirmed']])
  page = await h.send('/app/channels', undefined, h.owner)
  assert.equal(page.status, 200)
  assert.match(page.text, /Recovery confirmed · 1 change/)
  assert.match(page.text, /rate limited this sync \(HTTP 429\)/)
 } finally { await h.close() }
})

test('SYNC-007: calendar rate limits accept HTTP dates and fall back to the feed interval', async () => {
 const start = '2026-10-28T12:00:00.000Z', retryAt = '2026-10-28T12:03:00.000Z'
 let header = new Date(retryAt).toUTCString()
 const h = await harness({ now: start, outbound: () => new Response(null, { status: 429, headers: { 'Retry-After': header } }) })
 try {
  const home = await h.cmd('property.save', { name: 'Lake Loft', ownerName: 'Karen Ortiz', ownerEmail: 'karen@stay.example', commissionBps: 2000 })
  const { connection } = await h.cmd('channel.connect', { propertyId: home.id, channel: 'booking.com', url: 'https://calendar.stay.example/bookings.ics' })
  assert.equal(connection.nextPollAt, retryAt)
  header = 'May 2027'
  await h.restart({ now: retryAt })
  const retried = await h.cmd('channel.sync', { id: connection.id })
  assert.equal(retried.connection.nextPollAt, '2026-10-28T12:18:00.000Z')
  assert.equal(retried.connection.exception.id, connection.exception.id)
  assert.deepEqual(retried.connection.syncHistory.map(a => a.outcome), ['rate_limited', 'rate_limited'])
  header = '0'
  await h.restart({ now: retried.connection.nextPollAt })
  for (let i = 0; i < 10; i++) await h.cmd('channel.sync', { id: connection.id })
  const latest = (await h.accessState()).connections.find(row => row.id === connection.id)
  assert.equal(latest.syncHistory.length, 10)
  assert.ok(latest.syncHistory.every(attempt => attempt.at === retried.connection.nextPollAt))
 } finally { await h.close() }
})
