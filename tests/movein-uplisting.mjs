import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { harness } from './harness.mjs'

const asOf = '2026-12-05'
const provider = 'uplisting'
const listingId = 'migrate:uplisting:000041'
const fileNames = ['bookings.csv', 'cabin-cutover-uplisting.csv']

test('Uplisting Bookings Report moves into Cabin once and stays within the importing company', async t => {
  const first = await harness({ now: asOf + 'T12:00:00Z' })
  t.after(() => first.close())
  const second = await harness({ now: asOf + 'T12:00:00Z', auth: { OWNER_EMAIL: 'owner@second-company.example' } })
  t.after(() => second.close())

  const files = await Promise.all(fileNames.map(async name => ({
    name, text: await readFile(new URL(`./fixtures/movein/uplisting/${name}`, import.meta.url), 'utf8'),
  })))
  const page = await first.send('/app/import', undefined, first.owner)
  assert.equal(page.status, 200)
  assert.match(page.text, /<option value="uplisting"[^>]*>Uplisting<\/option>/)

  const form = new FormData()
  form.set('provider', provider)
  form.set('asOf', asOf)
  for (const file of files) form.append('sourceFiles', new File([file.text], file.name, { type: 'text/csv' }))
  const encoded = new Response(form)
  const preview = await first.mf.dispatchFetch(first.origin + '/app/action?name=import.provider.preview&returnTo=/app/import', {
    method: 'POST',
    headers: { origin: first.origin, cookie: first.owner, 'content-type': encoded.headers.get('content-type') },
    body: new Uint8Array(await encoded.arrayBuffer()),
  })
  assert.equal(preview.status, 200)
  const previewPage = await preview.text()
  assert.ok(previewPage.includes('Uplisting move-in'), previewPage.match(/role="alert">([^<]+)/)?.[1])
  const before = await first.state()
  assert.equal(before.properties.length, 0)
  assert.equal(before.bookings.length, 0)
  const [job] = before.importJobs
  assert.equal(job.plan.mappings.find(mapping => mapping.file === 'bookings.csv').kind, 'Uplisting Bookings Report')
  assert.deepEqual(job.plan.homes.map(home => [home.externalId, home.name, home.commissionBps]), [
    ['000041', 'Fern Lodge, "The Lookout"', 1850], ['000052', 'Cabaña del Lago', 2000],
  ])
  assert.deepEqual(job.plan.stays.map(stay => [stay.externalId, stay.listingId, stay.channel, stay.status]), [
    ['0009101', '000041', 'airbnb', 'confirmed'], ['0009102', '000041', 'direct', 'confirmed'],
    ['0009103', '000041', 'booking.com', 'cancelled'], ['0009104', '000052', 'vrbo', 'confirmed'],
    ['0009105', '000041', 'airbnb', 'confirmed'], ['0009106', '000052', 'booking.com', 'confirmed'],
    ['0009107', '000041', 'vrbo', 'confirmed'], ['0009108', '000052', 'direct', 'cancelled'],
  ])
  assert.deepEqual(job.plan.guests[0], {
    externalId: 'reservation:0009101:guest', name: 'Léa "Lee" Chen, Jr.',
    email: 'lea@example.test', phone: '+1 206 555 0101', location: { file: 'bookings.csv', row: 2 },
  })
  assert.equal(job.plan.guests[1].name, 'Mārtiņš Ozols')
  assert.equal(job.plan.guests[1].email, '')
  assert.equal(job.plan.guests[1].phone, '')
  assert.equal(job.plan.guests[5].name, '佐藤 美咲')
  for (const [row, id, reason] of [
    [10, '0009101', /Duplicate source reservation ID/],
    [11, '0009109', /Listing 000099 was refused or is missing/],
    [12, '0009110', /multi-unit/],
    [13, '0009111', /Stay dates must be valid/],
    [14, '0009112', /Guest email is invalid/],
    [15, '0009113', /Guest name is missing/],
    [16, '0009114', /Property ID is required/],
    [17, '0009115', /unsupported channel/],
    [18, '0009116', /Status must be confirmed or cancelled/],
    [19, '0009109', /Duplicate source reservation ID/],
  ]) {
    const refusal = job.plan.refusals.find(r => r.file === 'bookings.csv' && r.row === row && r.externalId === id)
    assert.match(refusal?.reason ?? '', reason)
  }
  const badReport = await first.cmd('import.provider.preview', {
    provider, asOf, files: [{ ...files[0], text: files[0].text.replace('Multi-unit name', 'Unknown field') }],
  })
  assert.equal(badReport.plan.stays.length, 0)
  assert.match(badReport.plan.refusals[0].reason, /missing columns: Multi-unit name/)

  const approval = { id: job.id, fingerprint: job.fingerprint }
  const input = { provider, asOf, files }
  const racingPreview = await first.cmd('import.provider.preview', input)
  const manager = await first.person('Rory', 'manager')
  await first.cmd('import.provider.preview', input, manager.cookie, 403)
  await first.cmd('import.provider.apply', approval, manager.cookie, 403)
  assert.deepEqual((await first.state(manager.cookie)).importJobs, [])
  await second.cmd('import.provider.apply', approval, second.owner, 404)
  assert.deepEqual((await second.state()).importJobs, [])

  const applied = await first.cmd('import.provider.apply', approval)
  assert.deepEqual(applied.reconciliation.source, { reservations: 18, futureNights: 28, ownerBalanceCents: 125042 })
  assert.deepEqual(applied.reconciliation.destination, { reservations: 8, futureNights: 12, ownerBalanceCents: 125042 })
  const state = await first.accessState()
  assert.equal(state.properties.length, 2)
  assert.equal(state.bookings.length, 8)
  const stay = state.bookings.find(booking => booking.uid === 'uplisting:0009101')
  assert.equal(stay.propertyId, listingId)
  assert.equal(stay.start, '2026-12-03')
  assert.equal(stay.end, '2026-12-07')
  assert.equal(stay.guestName, 'Léa "Lee" Chen, Jr.')
  assert.equal(stay.channelRef, 'HM7F3N51PL')
  assert.equal(state.bookings.find(booking => booking.uid === 'uplisting:0009103').channelRef, '0038390104')
  assert.equal(state.bookings.find(booking => booking.uid === 'uplisting:0009103').status, 'cancelled')
  assert.ok(state.connections.some(connection => connection.propertyId === listingId && connection.channel === 'airbnb'))
  assert.equal((await first.db.prepare('SELECT COUNT(*) n FROM cb_movein_guests').first()).n, 8)
  assert.ok(!(await first.db.prepare('SELECT 1 FROM cb_movein_guests WHERE data LIKE ?').bind('%Duplicate Guest%').first()))

  await first.cmd('import.provider.apply', approval, first.owner, 409)
  await first.cmd('import.provider.apply', { id: racingPreview.id, fingerprint: racingPreview.fingerprint }, first.owner, 409)
  const duplicate = await first.cmd('import.provider.preview', input)
  assert.equal(duplicate.plan.homes.length, 0)
  assert.ok(duplicate.plan.refusals.some(refusal => /already exists/.test(refusal.reason)))
  await first.cmd('import.provider.apply', { id: duplicate.id, fingerprint: duplicate.fingerprint }, first.owner, 409)
  assert.equal((await first.state()).bookings.length, 8)

  await first.cmd('import.provider.signoff', { ...approval, confirm: 'yes' }, first.owner, 400)
  const signed = await first.cmd('import.provider.signoff', {
    ...approval, confirm: 'yes', reservationsExplanation: 'Excluded refused bookings.',
    futureNightsExplanation: 'Excluded nights belonging to refused bookings.',
    refusalsExplanation: 'Duplicate kept once. Other refused rows need correction before cutover.',
  })
  assert.equal(signed.status, 'signed-off')

  assert.equal((await second.state()).bookings.length, 0)
  const secondFiles = files.map(file => ({ ...file, text: file.text.replace('Léa ""Lee"" Chen, Jr.', 'Mina Torres') }))
  const secondJob = await second.cmd('import.provider.preview', { ...input, files: secondFiles })
  await second.cmd('import.provider.apply', { id: secondJob.id, fingerprint: secondJob.fingerprint })
  assert.equal((await second.state()).bookings.find(booking => booking.uid === 'uplisting:0009101').guestName, 'Mina Torres')
  assert.equal((await first.state()).bookings.find(booking => booking.uid === 'uplisting:0009101').guestName, 'Léa "Lee" Chen, Jr.')
  await first.cmd('import.provider.undo', { id: job.id })
  assert.equal((await first.state()).bookings.length, 0)
  assert.equal((await second.state()).bookings.length, 8)
})
