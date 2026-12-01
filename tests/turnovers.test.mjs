import { seamEdge } from './seam-edge.mjs'
import { homeDay } from './home-calendar.mjs'
import { attestArrival } from './readiness-helpers.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { harness } from './harness.mjs'

// Synthetic homes, guests and staff. The only fakes are the network edges: the
// paid mail transport (tests/mail-edge.mjs) and Seam's lock API, which answers
// with responses in its documented shape (tests/fixtures/seam).
const photo = (await readFile('tests/fixtures/checklist.png')).toString('base64')
const day = n => homeDay(n, 'America/New_York'), ymd = n => day(n).replace(/-/g, '')
const ics = events => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Cabin documented fixture//EN\r\n' + events.map(e => `BEGIN:VEVENT\r\nUID:${e.uid}\r\nDTSTART;VALUE=DATE:${e.start}\r\nDTEND;VALUE=DATE:${e.end}\r\nSUMMARY:${e.summary}\r\nEND:VEVENT\r\n`).join('') + 'END:VCALENDAR\r\n'
const ADDRESS = '18 Fernwood Lane, Boone, NC 28607'

test('every stay creates its turnover and door codes, the cleaner is emailed and marks it ready with photos', async () => {
  const edge=seamEdge(),lock=edge.calls
  const h = await harness({outbound:edge.outbound,auth:{SEAM_API_KEY:'synthetic-cabin-1'}})
  try {
    const mail = async to => (await h.db.prepare('SELECT message FROM rer_mail_development_outbox ORDER BY sequence').all()).results.map(r => JSON.parse(r.message)).filter(m => m.to.includes(to))
    const home = await h.cmd('property.save', { name: 'Fernwood Cabin', ownerName: 'Morgan Lee', ownerEmail: 'morgan@stay.example', commissionBps: 2000 })
    const taylor = await h.person('Taylor'), casey = await h.person('Casey'), dale = await h.person('Dale')
    const settings = await h.cmd('home.settings', { propertyId: home.id, address: ADDRESS, timeZone: 'America/New_York', checkInTime: '16:00', checkOutTime: '10:00', cleanerId: taylor.id, maintenanceId: dale.id, checklist: ['Beds made', 'Kitchen clean'], photosRequired: 1, lockDeviceId: 'device-fixture-1' })
    assert.equal(settings.cleanerId, taylor.id)

    // A direct booking and an Airbnb stay right after it.
    const direct = await h.cmd('reservation.request', { propertyId: home.id, channel: 'direct', kind: 'stay', guestName: 'Ana Ruiz', start: day(3), end: day(6) })
    const feed = stay => h.cmd('calendar.prepare', { propertyId: home.id, channel: 'airbnb', calendar: ics([stay]) }).then(d => h.cmd('calendar.approve', { id: d.id, revision: d.revision }))
    await feed({ uid: 'airbnb-fern-1', start: ymd(6), end: ymd(9), summary: 'Reserved - Kai Moana' })
    let s = await h.accessState()
    const ana = s.bookings.find(b => b.id === direct.bookingId), kai = s.bookings.find(b => b.uid === 'airbnb-fern-1')
    const live = b => s.turnovers.filter(t => t.bookingId === b.id && t.status !== 'cancelled')
    assert.equal(live(ana).length, 1); assert.equal(live(kai).length, 1)
    let first = live(ana)[0]
    assert.deepEqual([first.status, first.cleanerId, first.windowStart, first.windowEnd, first.nextBookingId], ['approved', taylor.id, `${day(6)}T10:00`, `${day(6)}T16:00`, kai.id])
    const guestCode = b => s.codes.find(r => r.bookingId === b.id && r.holder === 'guest')
    assert.deepEqual([guestCode(ana).validFrom, guestCode(ana).validUntil], [`${day(3)}T16:00`, `${day(6)}T10:00`])
    assert.match(guestCode(kai).code, /^\d{4}$/)
    const taylorCode = s.codes.find(r => r.turnoverId === first.id && r.memberId === taylor.id && r.status === 'issued')
    assert.deepEqual([taylorCode.validFrom, taylorCode.validUntil], [first.windowStart, first.windowEnd])

    // Taylor is emailed the window, address and code; every code went to the lock.
    let sent = await mail('taylor@stay.example')
    const assigned = sent.find(m => m.text.includes(taylorCode.code))
    assert.ok(assigned && assigned.text.includes(ADDRESS) && assigned.subject.includes('Fernwood Cabin'))
    assert.equal(s.notices.find(n => n.recordId === first.id).status, 'sent')
    s = await h.accessState()
    assert.ok(s.codes.every(r => r.lock.state === 'set' && r.lock.providerId))
    assert.ok(lock.every(call => call.auth === 'Bearer synthetic-cabin-1'))
    const atHome = iso => new Date(iso).toLocaleString('sv-SE', { timeZone: 'America/New_York' }).slice(0, 16).replace(' ', 'T')
    const pushed = lock.find(call => call.action === 'create' && call.body.code === guestCode(ana).code)
    assert.deepEqual([pushed.body.device_id, atHome(pushed.body.starts_at), atHome(pushed.body.ends_at)], ['device-fixture-1', `${day(3)}T16:00`, `${day(6)}T10:00`])

    // Reassigning sends the job to Casey with fresh digits and tells Taylor.
    await h.cmd('turnover.assign', { id: first.id, revision: first.revision, cleanerId: casey.id })
    s = await h.accessState(); first = s.turnovers.find(t => t.id === first.id)
    const caseyCode = s.codes.find(r => r.turnoverId === first.id && r.memberId === casey.id && r.status === 'issued')
    assert.equal(s.codes.find(r => r.id === taylorCode.id).status, 'revoked')
    assert.ok((await mail('casey@stay.example')).some(m => m.text.includes(caseyCode.code) && m.text.includes(ADDRESS)))
    assert.equal((await mail('taylor@stay.example')).length, sent.length + 1)
    assert.ok(lock.some(call => call.action === 'delete' && call.body.access_code_id === taylorCode.lock.providerId))

    // Airbnb moves Kai's stay a day later: the turnover before it, its codes and Casey's email move with it.
    await feed({ uid: 'airbnb-fern-1', start: ymd(7), end: ymd(10), summary: 'Reserved - Kai Moana' })
    s = await h.accessState(); first = s.turnovers.find(t => t.id === first.id)
    assert.equal(first.windowEnd, `${day(7)}T16:00`)
    assert.equal(s.codes.find(r => r.id === caseyCode.id).validUntil, caseyCode.validUntil) // Moving the next arrival never grants days of cleaner access.
    assert.equal(guestCode(kai).validFrom, `${day(7)}T16:00`)
    assert.ok((await mail('casey@stay.example')).length >= 2)
    assert.equal(s.turnovers.filter(t => t.bookingId === kai.id && t.status !== 'cancelled').length, 1)

    // Casey sees only their own job and code: no guest codes or names.
    const mine = await h.accessState(casey.cookie)
    assert.deepEqual(mine.turnovers.map(t => t.id), [first.id]); assert.deepEqual(mine.codes.map(r => r.id), [caseyCode.id])
    assert.ok(mine.bookings.every(b => !b.guestName)); assert.equal(mine.homeSettings[0].address, ADDRESS)
    const androidJobs = '/api/cabin/android/turnovers', androidJob = `${androidJobs}/${first.id}`
    assert.equal((await h.send(androidJobs)).status, 401)
    assert.equal((await h.send(androidJobs, undefined, h.owner)).status, 403)
    const listed = await h.send(androidJobs, undefined, casey.cookie)
    assert.equal(listed.status, 200)
    assert.equal(listed.headers.get('cache-control'), 'no-store')
    assert.deepEqual(listed.value.turnovers.map(t => t.id), [first.id])
    const opened = await h.send(androidJob, undefined, casey.cookie)
    assert.equal(opened.status, 200)
    assert.deepEqual(opened.value.turnover, listed.value.turnovers[0])
    assert.equal(opened.value.turnover.address, ADDRESS)
    assert.ok(!opened.text.includes('Ana Ruiz'))
    assert.equal(opened.value.turnover.canComplete, true)
    assert.equal((await h.send(androidJob, undefined, taylor.cookie)).status, 404)

    // Complete a stay that has actually checked out, using the home's local day.
    // Changing requirements after dispatch reaches the same unfinished job.
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' })
    await h.cmd('reservation.move', { id: ana.id,revision:(await h.accessState()).bookings.find(row=>row.id===ana.id).revision, start: day(-2), end: today })
    await h.cmd('home.settings', { ...settings, revision: settings.revision, checkOutTime: '00:00', checklist: ['Beds made', 'Kitchen clean', 'Fresh towels'], photosRequired: 3 })
    s = await h.accessState(); first = s.turnovers.find(t => t.id === first.id)
    assert.deepEqual(first.checklist, ['Beds made', 'Kitchen clean', 'Fresh towels'])
    assert.equal(first.photosRequired, 3)
    const cleaningCode = s.codes.find(r => r.id === caseyCode.id)
    assert.equal(cleaningCode.validUntil.slice(0, 10), today)
    assert.ok(cleaningCode.validUntil < first.windowEnd)

    // Ready from the phone with several photos; fewer than the home asks for are refused.
    const out = await h.cmd('turnover.checkout', { id: first.id }, casey.cookie)
    assert.equal(out.checkedOut.source, 'cleaner'); await h.cmd('turnover.checkout', { id: first.id }, casey.cookie, 409)
    const ready = { id: first.id, revision: first.revision, bookingRevision: first.bookingRevision, checks: first.checklist, caption: 'Ready for Kai', photos: [1, 2, 3].map(() => ({ photo, mimeType: 'image/png' })) }
    await h.cmd('turnover.complete', ready, casey.cookie, 403, { origin: 'https://another-cabin.example' })
    await h.cmd('turnover.complete', { ...ready, bookingRevision: opened.value.turnover.bookingRevision }, casey.cookie, 409)
    await h.cmd('turnover.complete', { ...ready, photos: ready.photos.slice(0, 1) }, casey.cookie, 400)
    await h.cmd('turnover.complete', ready, taylor.cookie, 404)
    const done = await h.cmd('turnover.complete', ready, casey.cookie)
    assert.equal(done.completion.photos.length, 3)
    assert.equal((await h.send(androidJob, undefined, casey.cookie)).value.turnover.status, 'completed')
    assert.equal((await h.send(androidJob, undefined, taylor.cookie)).status, 404)
    for (const p of done.completion.photos) assert.equal((await h.mf.dispatchFetch(`${h.origin}/api/cabin/photos/${p.id}`, { headers: { cookie: h.owner } })).status, 200)
    const board = async () => (await h.send(`/app/readiness?from=${day(7)}`, undefined, h.owner)).text
    await attestArrival(h,kai.id)
    assert.match(await board(), /class="home-ready ready"/)

    // A broken patio light, reported from the turnover with a photo, goes to Dale and holds the home.
    const task = await h.cmd('task.raise', { turnoverId: first.id, title: 'Patio light out', blocking: true, photos: [{ photo, mimeType: 'image/png' }] }, casey.cookie)
    assert.equal(task.assigneeId, dale.id)
    assert.ok((await mail('dale@stay.example')).some(m => m.subject.includes('Patio light out') && m.text.includes(ADDRESS)))
    assert.match(await board(), /class="home-ready not-ready"/)
    // Casey's job page confirms the report was saved and keeps it on the job.
    const reported = (await h.send('/app/turnovers?done=task.raise', undefined, casey.cookie)).text
    assert.match(reported, /role="status">Reported\./); assert.match(reported, /You reported[\s\S]*Patio light out/)
    const fixed = await h.cmd('work.accept',{id:task.id,revision:(await h.accessState(dale.cookie)).tasks.find(t => t.id === task.id).revision},dale.cookie)
    await h.cmd('task.close', { id: fixed.id, revision: fixed.revision, checks:['Verify repair'], note: 'New bulb', photos: [{ photo, mimeType: 'image/png' }] }, dale.cookie)
    await attestArrival(h,kai.id)
    assert.match(await board(), /class="home-ready ready"/)

    // The guest's stay page shows their code; cancelling the stay cancels its turnover and code.
    s = await h.accessState()
    const kaiBooking=s.bookings.find(b=>b.id===kai.id)
    await h.cmd('booking.details',{id:kai.id,revision:kaiBooking.revision,guestName:kaiBooking.guestName,guestEmail:'synthetic-cabin-1@stay.example'})
    const guestCookie=await h.verifyGuest(guestCode(kai).link)
    const page = await h.send(`/stay/${guestCode(kai).link}`, undefined, guestCookie)
    assert.equal(page.status, 200); assert.ok(page.text.includes(guestCode(kai).code))
    const later = s.turnovers.find(t => t.bookingId === kai.id && t.status === 'approved')
    await feed({ uid: 'airbnb-fern-other', start: ymd(20), end: ymd(22), summary: 'Reserved' })
    s = await h.accessState()
    assert.equal(s.turnovers.find(t => t.id === later.id).status, 'cancelled')
    assert.equal(guestCode(kai).status, 'revoked')
    assert.ok(!(await h.send(`/stay/${guestCode(kai).link}`, undefined, '')).text.includes(`>${guestCode(kai).code}<`))
    assert.ok(s.notices.some(n => n.kind === 'cancelled' && n.recordId === later.id && n.memberId === taylor.id && n.status === 'sent'))

    // A newly booked arrival shortens a completed job's gap without losing valid
    // evidence. Moving the preceding stay then requires a fresh cleaning.
    const inserted = await h.cmd('reservation.request', { propertyId: home.id, channel: 'direct', kind: 'stay', guestName: 'Robin', start: day(2), end: day(3) })
    s = await h.accessState(); first = s.turnovers.find(t => t.id === first.id)
    assert.equal(first.status, 'completed')
    assert.equal(first.nextBookingId, inserted.bookingId)
    assert.equal(first.windowEnd, `${day(2)}T16:00`)
    await attestArrival(h,inserted.bookingId)
    assert.match((await h.send(`/app/readiness?from=${day(2)}`, undefined, h.owner)).text, /class="home-ready ready"/)
    await h.cmd('reservation.move', { id: ana.id,revision:(await h.accessState()).bookings.find(row=>row.id===ana.id).revision, start: day(-2), end: day(1) })
    s = await h.accessState(); first = s.turnovers.find(t => t.id === first.id)
    assert.equal(first.status, 'approved')
    assert.equal(first.completion, undefined)
    assert.equal(first.checkedOut, undefined)
    assert.match((await h.send(`/app/readiness?from=${day(2)}`, undefined, h.owner)).text, /class="home-ready not-ready"/)

    // Casey is told why. Once that stay has checked out, the reopened job is marked
    // ready again: the photos it already holds are reused, and only a new one is stored.
    assert.match((await h.send('/app/turnovers', undefined, casey.cookie)).text, /Reopened [^<]*<\/strong>: the stay before it changed/)
    await h.cmd('reservation.move', { id: ana.id,revision:(await h.accessState()).bookings.find(row=>row.id===ana.id).revision, start: day(-2), end: today })
    s = await h.accessState(); first = s.turnovers.find(t => t.id === first.id)
    const again = await h.cmd('turnover.complete', { ...ready, revision: first.revision, checks: first.checklist, photos: [...ready.photos, ready.photos[0]] }, casey.cookie)
    assert.equal(again.status, 'completed')
    assert.deepEqual(again.completion.photos.slice(0, 3).map(p => p.id), done.completion.photos.map(p => p.id))
    assert.equal((await h.db.prepare('SELECT COUNT(*) AS n FROM cb_photos WHERE turnover_id=?').bind(first.id).first()).n, 4)
    assert.match((await h.send(`/app/turnovers?done=turnover.complete&record=${first.id}`, undefined, casey.cookie)).text, /role="status">Marked ready with 4 photos\./)
    await attestArrival(h,inserted.bookingId)
    assert.match((await h.send(`/app/readiness?from=${day(2)}`, undefined, h.owner)).text, /class="home-ready ready"/)

    const otherHome = await h.cmd('property.save', { name: 'Pine Ridge', ownerName: 'Morgan Lee', ownerEmail: 'morgan@stay.example', commissionBps: 2000 })
    const { id, revision, name, email, role } = casey
    const scoped = await h.cmd('member.save', { id, revision, name, email, role, active: true, propertyIds: [otherHome.id], actions: ['operations:read'] })
    assert.deepEqual((await h.send(androidJobs, undefined, casey.cookie)).value.turnovers, [])
    assert.equal((await h.send(androidJob, undefined, casey.cookie)).status, 404)
    const noRead = await h.cmd('member.save', { ...scoped, propertyIds: [home.id], actions: ['turnover.complete'] })
    assert.equal((await h.send(androidJobs, undefined, casey.cookie)).status, 403)
    await h.cmd('member.save', { ...noRead, active: false })
    assert.equal((await h.send(androidJobs, undefined, casey.cookie)).status, 403)
  } finally { await h.close() }
})


test('departure and ready are refused until the preceding booking checks out in the home time zone', async () => {
  const h = await harness()
  try {
    const home = await h.cmd('property.save', { name: 'Pacific Cottage', ownerName: 'Morgan', ownerEmail: 'morgan@stay.example', commissionBps: 2000 })
    const cleaner = await h.person('Avery')
    const zone = ['Pacific/Honolulu', 'America/New_York'].find(timeZone => Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(new Date())) < 22)
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: zone })
    const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10)
    const settings = await h.cmd('home.settings', { propertyId: home.id, address: ADDRESS, timeZone: zone, checkInTime: '23:59', checkOutTime: '23:59', cleanerId: cleaner.id, checklist: ['Ready for arrival'], photosRequired: 1 })
    const futureDay = n => new Date(Date.parse(today + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
    const request = await h.cmd('reservation.request', { propertyId: home.id, channel: 'direct', kind: 'stay', guestName: 'Jo', start: futureDay(2), end: futureDay(3) })
    let s = await h.accessState(), job = s.turnovers.find(t => t.bookingId === request.bookingId)
    const complete = () => ({ id: job.id, revision: job.revision, checks: job.checklist, caption: 'Home ready', photos: [{ photo, mimeType: 'image/png' }] })
    // A valid checklist and photo cannot finish a stay that has not happened.
    await h.cmd('turnover.checkout', { id: job.id }, cleaner.cookie, 409)
    await h.cmd('turnover.complete', complete(), cleaner.cookie, 409)
    await h.cmd('reservation.move', { id: request.bookingId,revision:(await h.accessState()).bookings.find(row=>row.id===request.bookingId).revision, start: yesterday, end: today })
    s = await h.accessState(); job = s.turnovers.find(t => t.id === job.id)
    // Checkout day alone is insufficient: 23:59 at the home has not happened.
    await h.cmd('turnover.checkout', { id: job.id }, cleaner.cookie, 409)
    await h.cmd('turnover.checkout', { id: job.id }, h.owner, 409)
    await h.cmd('turnover.complete', complete(), cleaner.cookie, 409)
    s = await h.accessState(); assert.equal(s.turnovers.find(t => t.id === job.id).checkedOut, undefined)
    assert.match((await h.send(`/app/readiness?from=${today}`, undefined, h.owner)).text, /class="home-ready not-ready"/)
    // The same public commands succeed once that home's scheduled checkout is past.
    await h.cmd('home.settings', { ...settings, checkOutTime: '00:00' })
    s = await h.accessState(); job = s.turnovers.find(t => t.id === job.id)
    await h.cmd('turnover.checkout', { id: job.id }, cleaner.cookie)
    const done = await h.cmd('turnover.complete', complete(), cleaner.cookie)
    assert.equal(done.status, 'completed')
    assert.match((await h.send(`/app/readiness?from=${today}`, undefined, h.owner)).text, /class="home-ready ready"/)
  } finally { await h.close() }
})
