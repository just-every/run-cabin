import { homeDay } from './home-calendar.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { harness } from './harness.mjs'
import { exportRow } from '../src/cabin/archive/transform.mjs'
import { liveMailConfigured } from '../src/mail-config.mjs'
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

const capabilityNames = ['Calendar sync', 'Direct payments', 'Guest messages', 'Door codes']
const saveHome = (h, name) => h.cmd('property.save', {name, ownerName:'Morgan Example', ownerEmail:'morgan@stay.example', commissionBps:2000})
function homeChecklist(html, home) {
 const card = html.match(new RegExp(`<article class="record" id="connections-home-${home.id}">([\\s\\S]*?)</article>`))?.[1]
 assert.ok(card, `missing Connections checklist for ${home.name}`)
 assert.ok(card.includes(home.name))
 return card
}
function assertStatuses(card, statuses) {
 assert.deepEqual([...card.matchAll(/<li><strong>([^<]+)<\/strong> <span class="badge">([^<]+)<\/span>/g)].map(m => [m[1], m[2]]),
  capabilityNames.map((name, index) => [name, statuses[index]]))
}
async function checklistPage(h, requests, cookie = h.owner) {
 const before = requests.length
 const page = await h.send('/app/channels', undefined, cookie)
 assert.equal(page.status, 200)
 assert.match(page.text, /<h2>Connections checklist<\/h2>/)
 assert.equal(requests.length, before, 'opening Channels must not call a provider')
 return page.text
}

test('BOUNDARY-001: a working iCal feed enables only calendar sync for its home', async () => {
 const requests = []
 let healthy = true
 const h = await harness({outbound: request => {
  const url = new URL(request.url)
  requests.push(url.host)
  return url.host === 'calendar.stay.example' && url.pathname === '/home.ics' && healthy ? new Response(feed(day(10), day(12))) : new Response('Unavailable', {status:503})
 }})
 try {
  const home = await saveHome(h, 'Lake Loft'), other = await saveHome(h, 'Pine Ridge')
  const setup = ['Setup needed', 'Setup needed', 'Setup needed', 'Setup needed']
  const read = async () => homeChecklist(await checklistPage(h, requests), home)
  assertStatuses(await read(), setup)
  const link = await h.cmd('channel.connect', {propertyId:home.id, channel:'ical', name:'Partner calendar', url:'https://calendar.stay.example/home.ics'})
  assert.equal(link.connection.status, 'ok')
  const manager = await h.person('Casey', 'manager')
  const page = await checklistPage(h, requests, manager.cookie)
  const ready = homeChecklist(page, home)
  assertStatuses(ready, ['Ready', ...setup.slice(1)])
  assertStatuses(homeChecklist(page, other), setup)
  assert.match(ready, /Installation owner<\/strong> · <a href="\/app\/direct">Connect Stripe/)
  assert.match(ready, /Property manager<\/strong> · <a href="\/app\/turnovers">Save this home’s smart-lock device ID/)
  assert.match(ready, /Configure a production email sender/)
  assert.doesNotMatch(ready, /calendar\.stay\.example/)
  const cleaner = await h.person('Taylor')
  assert.equal((await h.send('/app/channels', undefined, cleaner.cookie)).status, 403)
  assert.equal((await h.send('/app/channels')).status, 303)
  const scoped = await h.cmd('member.save', {name:'Scoped manager', email:'scoped@stay.example', pmsRole:'manager', propertyIds:[other.id], actions:['calendar:read'], active:true})
  await h.cmd('member.invite', {id:scoped.id})
  const scopedPage = await h.send('/app/channels', undefined, await h.signIn(scoped.email))
  assert.equal(scopedPage.status, 403)
  assert.doesNotMatch(scopedPage.text, /Lake Loft|Connections checklist/)

  const revoke = await h.cmd('provider.sharing', {id:'calendars', operation:'revoke', securityRevision:''})
  const revoked = await read()
  assertStatuses(revoked, ['Revoked', ...setup.slice(1)])
  assert.match(revoked, /Installation owner<\/strong> · <a href="#provider-calendars">Review and reconnect Calendar providers/)
  await h.cmd('provider.sharing', {id:'calendars', operation:'grant', securityRevision:revoke.revision, propertyIds:[home.id], actions:['calendar:read'], confirm:'yes'})
  const reconnected = await checklistPage(h, requests)
  assertStatuses(homeChecklist(reconnected, home), ['Ready', ...setup.slice(1)])
  assertStatuses(homeChecklist(reconnected, other), ['Outside grant', ...setup.slice(1)])

  const {connection: failing} = await h.cmd('channel.connect', {propertyId:home.id, channel:'ical', name:'Failing calendar', url:'https://calendar.stay.example/failing.ics'})
  const mixed = await read()
  assertStatuses(mixed, ['Needs attention', ...setup.slice(1)])
  assert.match(mixed, /1 of 2 connected feeds last synced successfully/)
  await h.cmd('channel.disconnect', {id:failing.id})
  assertStatuses(await read(), ['Ready', ...setup.slice(1)])

  healthy = false
  await h.cmd('channel.sync', {id:link.connection.id})
  assertStatuses(await read(), ['Needs attention', ...setup.slice(1)])
  assert.match(await read(), /Property manager<\/strong> · <a [^>]+>Review the failing feed/)
  assert.deepEqual(requests, Array(3).fill('calendar.stay.example'))
 } finally { await h.close() }
})

test('BOUNDARY-001: a restored feed needs review and a fresh link before readiness returns', async () => {
 const requests = []
 const h = await harness({outbound: request => { requests.push(new URL(request.url).pathname); return new Response(feed(day(10), day(12))) }})
 try {
  const home = await saveHome(h, 'Restored Cabin')
  const input = {propertyId:home.id, channel:'ical', name:'Partner calendar', url:'https://calendar.stay.example/old.ics'}
  const {connection} = await h.cmd('channel.connect', input)
  // Use the archive's portable record representation inside the isolated test database.
  const restore = exportRow('cb_restore_review', await h.db.prepare('SELECT * FROM cb_restore_review WHERE id=1').first())
  const saved = exportRow('cb_records', await h.db.prepare("SELECT * FROM cb_records WHERE kind='connections' AND id=?").bind(connection.id).first())
  await h.db.batch([
   h.db.prepare('UPDATE cb_restore_review SET restored=?,reviewed=?,revision=? WHERE id=1').bind(restore.restored, restore.reviewed, restore.revision),
   h.db.prepare("UPDATE cb_records SET data=? WHERE kind='connections' AND id=?").bind(saved.data, connection.id),
  ])
  const read = async () => homeChecklist(await checklistPage(h, requests), home)
  const fixed = {...input, id:connection.id, revision:connection.revision, url:'https://calendar.stay.example/fresh.ics'}
  const paused = await read()
  assertStatuses(paused, capabilityNames.map(() => 'Restore paused'))
  assert.match(paused, /Installation owner<\/strong> · <a href="#restore-review">Review the restored installation/)
  await h.cmd('channel.update', fixed, h.owner, 409)
  await h.cmd('restore.review', {revision:restore.revision, confirm:'yes'})
  const reviewed = await read()
  const other = ['Setup needed', 'Setup needed', 'Setup needed']
  assertStatuses(reviewed, ['Restore paused', ...other])
  assert.match(reviewed, /Property manager<\/strong> · <a [^>]+>Replace each restored calendar/)
  assert.deepEqual(requests, ['/old.ics'])
  assert.equal((await h.cmd('channel.update', fixed)).connection.status, 'ok')
  await h.restart()
  assertStatuses(await read(), ['Ready', ...other])
  assert.deepEqual(requests, ['/old.ics', '/fresh.ics'])
 } finally { await h.close() }
})

test('BOUNDARY-001: direct payments, messaging and door codes depend on saved setup and home grants', async () => {
 const requests = []
 const fakeValue = () => crypto.randomUUID().replaceAll('-', '')
 const h = await harness({auth:{STRIPE_TEST_SECRET_KEY:'sk_test_' + fakeValue()}, outbound: request => {
  const url = new URL(request.url)
  requests.push([request.method, url.host, url.pathname])
  if (request.method === 'POST' && url.pathname === '/v1/checkout/sessions') return Response.json({id:'cs_test_cabin', url:'https://checkout.stripe.com/example'})
  if (url.pathname === '/v1/balance') return Response.json({livemode:true})
  return new Response('Unexpected request', {status:599})
 }})
 try {
  const home = await saveHome(h, 'Configured Home'), other = await saveHome(h, 'Other Home')
  const read = async () => homeChecklist(await checklistPage(h, requests), home)
  await h.cmd('direct.configure', {propertyId:home.id, enabled:true, slug:'configured-home', description:'Lakeside cabin', nightlyCents:18000, cleaningCents:0, extraGuestCents:0, includedGuests:2, maxGuests:4, minNights:2, maxNights:14, minGapNights:0, depositCents:0, releaseHours:0, taxLabel:'Lodging tax', taxBps:0, countyTaxLabel:'County lodging tax', countyTaxBps:0, agreement:'No smoking.', requireIdentity:false})
  // Other dashboard snapshots poll a pending Stripe checkout. Channels reads only local settings.
  await h.cmd('direct.stripe.test', {})
  assertStatuses(await read(), ['Setup needed', 'Test mode', 'Setup needed', 'Setup needed'])
  await h.cmd('direct.stripe.save', {mode:'live', key:'sk_live_' + fakeValue(), liveConsent:'yes'})
  await h.cmd('home.settings', {propertyId:home.id, address:'1 Lake Road', checklist:['Check the entry'], lockDeviceId:'test-lock-device'})
  await h.cmd('home.settings', {propertyId:other.id, address:'2 Lake Road', checklist:['Check the entry'], lockDeviceId:'other-lock-device'})
  await h.cmd('provider.sharing', {id:'seam', operation:'credential', securityRevision:'', propertyIds:[home.id], actions:['access:write'], confirm:'yes', SEAM_API_KEY:fakeValue()})
  const sms = {id:'twilio', propertyIds:[home.id], actions:['message:send'], confirm:'yes'}
  const saveSms = securityRevision => h.cmd('provider.sharing', {...sms, operation:'credential', securityRevision, TWILIO_ACCOUNT_SID:'AC' + fakeValue(), TWILIO_AUTH_TOKEN:fakeValue(), TWILIO_FROM:'+12025550120'})
  const connected = await saveSms('')
  const page = await checklistPage(h, requests)
  assertStatuses(homeChecklist(page, home), ['Setup needed', 'Configured', 'Configured', 'Configured'])
  assert.match(homeChecklist(page, home), /Configured routes: Text messages/)
  assertStatuses(homeChecklist(page, other), ['Setup needed', 'Setup needed', 'Outside grant', 'Outside grant'])
  const revoked = await h.cmd('provider.sharing', {id:'twilio', operation:'revoke', securityRevision:connected.revision})
  assertStatuses(await read(), ['Setup needed', 'Configured', 'Revoked', 'Configured'])
  const grant = await h.cmd('provider.sharing', {...sms, operation:'grant', securityRevision:revoked.revision})
  assertStatuses(await read(), ['Setup needed', 'Configured', 'Setup needed', 'Configured'])
  await saveSms(grant.revision)
  assertStatuses(await read(), ['Setup needed', 'Configured', 'Configured', 'Configured'])
  assert.deepEqual(requests, [['POST', 'api.stripe.com', '/v1/checkout/sessions'], ['GET', 'api.stripe.com', '/v1/balance']])
 } finally { await h.close() }
})

test('BOUNDARY-001: guest email needs a valid production sender address', () => {
 const production = {MAIL_PROVIDER:'resend', MAIL_API_KEY:crypto.randomUUID()}
 assert.equal(liveMailConfigured({...production, MAIL_FROM:'invalid sender'}), false)
 assert.equal(liveMailConfigured({...production, MAIL_FROM:'Cabin Host <host@stay.example>'}), true)
})
