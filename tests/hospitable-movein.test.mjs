import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { harness } from './harness.mjs'

const asOf = '2026-10-17'
const propertyId = 'migrate:hospitable:546546'
const guestId = '5b6cf406-9460-48bb-815e-3e403c318d01'
const reservationId = 'a84ea0af-3f1c-49d8-bf76-4e3438043b01'

async function sourceFiles() {
  return Promise.all(['reservations.csv', 'cabin-cutover-hospitable.csv'].map(async name => ({
    name, text: await readFile(new URL(`fixtures/movein/hospitable/${name}`, import.meta.url), 'utf8'),
  })))
}

function oneReservation(files, listing = '546546') {
  const [header, row] = files[0].text.trimEnd().split('\n')
  return [
    { ...files[0], text: [header, row.replace(',546546,', `,${listing},`)].join('\n') },
    { ...files[1], text: files[1].text.replaceAll(',546546,', `,${listing},`) },
  ]
}

function approve(h, job, cookie = h.owner, status = 200) {
  return h.cmd('import.provider.apply', { id: job.id, fingerprint: job.fingerprint }, cookie, status)
}

test('Hospitable Full Reservation Details imports through Move in and reports skipped source lines', async t => {
  const h = await harness({ now: `${asOf}T12:00:00Z` })
  t.after(() => h.close())
  const files = await sourceFiles()
  const input = { provider: 'hospitable', asOf, files }
  const page = await h.send('/app/import', undefined, h.owner)
  assert.equal(page.status, 200)
  assert.match(page.text, /<option value="hospitable">Hospitable<\/option>/)

  const form = new FormData()
  form.set('provider', input.provider)
  form.set('asOf', input.asOf)
  for (const { name, text } of files) form.append('sourceFiles', new File([text], name, { type: 'text/csv' }))
  const multipart = new Response(form)
  const response = await h.mf.dispatchFetch(h.origin + '/app/action?name=import.provider.preview&returnTo=/app/import', {
    method: 'POST', headers: { origin: h.origin, cookie: h.owner, 'content-type': multipart.headers.get('content-type') },
    body: new Uint8Array(await multipart.arrayBuffer()),
  })
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.ok(html.includes('Hospitable Full Reservation Details'), html.match(/role="alert"[^>]*>([^<]+)/)?.[1])
  assert.match(html, /Columns excluded from import/)
  assert.match(html, /<div>payout<\/div>/)
  assert.match(html, /<div>property_timezone<\/div>/)
  assert.doesNotMatch(html, /<div>824\.19<\/div>/)
  const preview = await h.state()
  assert.equal(preview.properties.length, 0)
  assert.equal(preview.bookings.length, 0)
  const job = preview.importJobs.find(job => job.provider === 'hospitable')
  assert.equal(job.plan.homes.length, 2)
  assert.equal(job.plan.stays.length, 9)
  assert.equal(job.plan.guests.length, 8)
  assert.deepEqual(job.plan.guests.find(guest => guest.externalId === guestId), {
    externalId: guestId, name: 'Élena "Nell" García', email: 'elena@guest.example', phone: '+1 (503) 555-0130',
    location: { file: 'reservations.csv', row: 2 },
  })
  assert.deepEqual(job.plan.stays.filter(stay => stay.guestId === guestId).map(stay => stay.location.row), [2, 18])
  assert.deepEqual(job.plan.stays.find(stay => stay.location.row === 18).guestContact, {
    name: 'Élena "Nell" García', email: '', phone: '+1 (503) 555-0198',
  })
  assert.deepEqual(job.plan.mappings.find(mapping => mapping.file === 'reservations.csv').unmapped, [
    { column: 'currency', populatedRows: 17 },
    { column: 'payout', populatedRows: 4 },
    { column: 'property_timezone', populatedRows: 1 },
    { column: 'guest_count', populatedRows: 1 },
    { column: 'thread_uuid', populatedRows: 0 },
  ])
  assert.equal(job.plan.refusals.length, 9)
  for (const [row, reason] of [
    [10, /duplicate source reservation/i], [11, /unsupported Hospitable status/i],
    [12, /invalid Hospitable checkin_date/i], [13, /property_id are required/],
    [14, /missing owner terms/i], [14, /listing .* refused or is missing/i],
    [15, /unsupported Hospitable platform/i], [16, /guest name is missing/i], [17, /overlaps reservation/i],
  ]) {
    assert.ok(job.plan.refusals.some(refusal => refusal.file === 'reservations.csv' && refusal.row === row && reason.test(refusal.reason)), `Expected ${reason} on row ${row}`)
  }

  const imported = await approve(h, job)
  assert.deepEqual(imported.reconciliation.source, { reservations: 17, futureNights: 35, ownerBalanceCents: 31245 })
  assert.deepEqual(imported.reconciliation.destination, { reservations: 9, futureNights: 20, ownerBalanceCents: 31245 })
  const state = await h.accessState()
  const home = state.properties.find(home => home.id === propertyId)
  assert.equal(home.name, 'Cabaña "Luna", Lake House')
  assert.equal(home.ownerEmail, 'diana@owner.example')
  assert.equal(home.commissionBps, 1850)
  assert.ok(state.connections.some(link => link.propertyId === propertyId && link.channel === 'airbnb'))
  const booking = state.bookings.find(stay => stay.channelRef === 'HMAP4K6Z5X')
  assert.equal(booking.uid, `hospitable:${reservationId}`)
  assert.equal(booking.propertyId, propertyId)
  assert.equal(booking.guestName, 'Élena "Nell" García')
  assert.equal(booking.guestEmail, 'elena@guest.example')
  assert.deepEqual([booking.start, booking.end, booking.status, booking.channel], ['2026-10-17', '2026-10-21', 'confirmed', 'airbnb'])
  const returning = state.bookings.find(stay => stay.channelRef === 'HMNT47H2R7')
  assert.ok(!returning.guestEmail)
  assert.equal(returning.guestPhone, '+1 (503) 555-0198')
  const bookingCom = state.bookings.find(stay => stay.channelRef === '4817006822')
  assert.deepEqual([bookingCom.start, bookingCom.end, bookingCom.channel], ['2026-11-01', '2026-11-04', 'booking.com'])
  assert.equal(state.bookings.find(stay => stay.channelRef === 'HMJR38Q67H').status, 'cancelled')
  assert.equal(state.bookings.find(stay => stay.channelRef === 'HOST-3Z2H1G').channel, 'direct')
  const blankContact = state.bookings.find(stay => stay.channelRef === 'HA-622JQH')
  assert.equal(blankContact.guestName, 'Saoirse')
  assert.ok(!blankContact.guestEmail)
  assert.deepEqual(state.scheduled, [])
  assert.deepEqual(state.payouts, [])
  const sources = await h.db.prepare('SELECT data FROM cb_movein_guests').all()
  assert.equal(sources.results.length, 8)
  assert.ok(sources.results.every(row => !/duplicate@|unmapped@|overlap@|private@/.test(row.data)))

  await approve(h, job, h.owner, 409)
  const replay = await h.cmd('import.provider.preview', input)
  assert.deepEqual([replay.plan.homes.length, replay.plan.stays.length, replay.plan.guests.length], [0, 0, 0])
  assert.ok(replay.plan.refusals.some(refusal => /listing already exists/.test(refusal.reason)))
  await approve(h, replay, h.owner, 409)
  assert.deepEqual((await h.state()).bookings, state.bookings)
  assert.equal((await h.db.prepare('SELECT COUNT(*) AS total FROM cb_movein_guests').first()).total, 8)

  const kpi = await h.cmd('import.provider.preview', { ...input, files: [{ name: 'kpis.csv', text: 'identifier,title,value_type,value\nreservations,Reservations,number,17' }] })
  assert.equal(kpi.plan.stays.length, 0)
  assert.match(kpi.plan.refusals[0].reason, /Full Reservation Details CSV.*uuid/)

  const signoff = { id: job.id, fingerprint: job.fingerprint, confirm: 'yes' }
  await h.cmd('import.provider.signoff', signoff, h.owner, 400)
  const signed = await h.cmd('import.provider.signoff', {
    ...signoff, reservationsExplanation: 'Accounted for eight excluded source rows in Hospitable.',
    futureNightsExplanation: 'Excluded source rows account for the night difference.',
    refusalsExplanation: 'Reviewed each refused listing and reservation against Hospitable.',
  })
  assert.equal(signed.status, 'signed-off')
  assert.deepEqual((await h.state()).scheduled, [])
  assert.equal((await h.cmd('import.provider.undo', { id: job.id })).status, 'undone')
  assert.deepEqual((await h.state()).bookings, [])
})

test('Hospitable reports missing guest columns and duplicate reservations across cutover plans', async t => {
  const h = await harness({ now: `${asOf}T12:00:00Z` })
  t.after(() => h.close())
  const files = await sourceFiles()
  const preview = files => h.cmd('import.provider.preview', { provider: 'hospitable', asOf, files })
  const defaultReport = {
    name: 'hospitable-default.csv',
    text: 'uuid,code,property_id,property_name,checkin_date,checkout_date,platform,status,guest_count,guests_pets,nights,currency,payout\n' +
      `${reservationId},HMAP4K6Z5X,546546,Lake House,46312,46316,airbnb,accepted,2,0,4,USD,824.19\n`,
  }
  const missingNames = await preview([defaultReport, files[1]])
  assert.equal(missingNames.plan.stays.length, 0)
  assert.match(missingNames.plan.refusals[0].reason, /enable guest name columns/)
  const historical = { ...defaultReport, text: defaultReport.text
    .replace('currency,payout\n', 'currency,payout,guest_first_name\n')
    .replace('46312,46316', '44627,44634').replace('824.19\n', '824.19,Alex\n') }
  const initial = await preview([historical, files[1]])
  assert.deepEqual(initial.plan.stays.map(stay => [stay.start, stay.end]), [['2022-03-07', '2022-03-14']])
  assert.equal(initial.reconciliation.destination.futureNights, 0)

  const alternate = await preview(oneReservation(files, '777777'))
  assert.equal(alternate.plan.stays.length, 1)
  await approve(h, initial)
  await approve(h, alternate, h.owner, 409)
  const duplicate = await preview(oneReservation(files, '777777'))
  assert.equal(duplicate.plan.stays.length, 0)
  assert.ok(duplicate.plan.refusals.some(refusal => refusal.externalId === reservationId && /reservation already exists/.test(refusal.reason)))
  assert.equal((await h.state()).bookings.length, 1)
})

test('Hospitable import jobs and records stay in the owning Cabin installation', async t => {
  const first = await harness({ now: `${asOf}T12:00:00Z`, auth: { OWNER_EMAIL: 'owner@first-company.example' } })
  t.after(() => first.close())
  const second = await harness({ now: `${asOf}T12:00:00Z`, auth: { OWNER_EMAIL: 'owner@second-company.example' } })
  t.after(() => second.close())
  const files = await sourceFiles()
  const job = await first.cmd('import.provider.preview', { provider: 'hospitable', asOf, files })
  const manager = await first.person('Marin', 'manager')
  await approve(first, job, manager.cookie, 403)
  assert.deepEqual((await first.state(manager.cookie)).importJobs, [])
  await approve(first, job, second.owner, 401)
  await approve(second, job, second.owner, 404)
  await approve(first, job)
  assert.deepEqual((await second.state()).bookings, [])
  assert.deepEqual((await second.state()).importJobs, [])

  const secondFiles = files.map(({ name, text }) => ({ name, text: text
    .replaceAll('elena@guest.example', 'traveler@second-company.example')
    .replaceAll('diana@owner.example', 'rental-owner@second-company.example'),
  }))
  const secondJob = await second.cmd('import.provider.preview', { provider: 'hospitable', asOf, files: secondFiles })
  await approve(second, secondJob)
  for (const [h, guestEmail, ownerEmail] of [
    [first, 'elena@guest.example', 'diana@owner.example'],
    [second, 'traveler@second-company.example', 'rental-owner@second-company.example'],
  ]) {
    const state = await h.state()
    assert.equal(state.bookings.find(stay => stay.uid === `hospitable:${reservationId}`).guestEmail, guestEmail)
    assert.equal(state.properties.find(home => home.id === propertyId).ownerEmail, ownerEmail)
    assert.equal(state.importJobs.length, 1)
  }
  const before = await second.state()
  assert.deepEqual(before.scheduled, [])
  await second.cmd('inbox.lifecycle', {
    propertyId, revision: before.inbox[0]?.revision ?? '', managerEmail: 'owner@second-company.example',
    email: 'on', checkoutEnabled: 'on',
  })
  const after = await second.state()
  assert.ok(after.scheduled.length)
  assert.ok(after.scheduled.every(message => message.propertyId === propertyId && message.rule === 'checkout'))
  assert.deepEqual((await first.state()).scheduled, [])
})
