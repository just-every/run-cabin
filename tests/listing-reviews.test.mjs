import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { harness } from './harness.mjs'

test('SYNC-005: channel listing reviews preserve overrides, release only selected photos and require current approval', async () => {
 const h = await harness()
 try {
  const owner = { ownerName: 'Morgan Owner', ownerEmail: 'morgan@stay.example', commissionBps: 2000 }
  const home = await h.cmd('property.save', { ...owner, name: 'Lake Loft' })
  const other = await h.cmd('property.save', { ...owner, name: 'Other Cabin' })
  const propertyId = home.id
  const approvedBytes = await readFile('tests/fixtures/checklist.png')
  const privateBytes = await readFile('public/brand/favicon-16.png')
  const listingIds = { airbnb: 'AIR-LOFT', vrbo: 'VR-LOFT', 'booking.com': 'BC-LOFT' }
  const profile = await h.cmd('property.profile', {
   propertyId, address: '18 Lake Road, Portland, Maine', timeZone: 'America/New_York', occupancyLimit: 4,
   amenities: ['Lake access', 'Wi-Fi'], houseRules: 'Quiet after 10 pm', listingIds,
   emergencyName: 'Private Contact', emergencyPhone: '+1 607 555 0101',
   photos: [approvedBytes, privateBytes].map(bytes => ({ photo: bytes.toString('base64'), mimeType: 'image/png' })),
  })
  const [approved, privatePhoto] = profile.photos
  await h.cmd('direct.configure', {
   propertyId, enabled: true, slug: 'lake-loft', description: 'Shared copy from Direct bookings',
   nightlyCents: 15000, cleaningCents: 0, extraGuestCents: 0, includedGuests: 2, maxGuests: 4,
   minNights: 2, maxNights: 28, minGapNights: 0, depositCents: 0, releaseHours: 0,
   taxLabel: 'Maine', taxBps: 0, countyTaxLabel: '', countyTaxBps: 0, agreement: 'No smoking',
  })
  const site = { name: 'Maine Rest', listings: [{ propertyId, photoIds: [approved.id] }] }
  let saved = await h.cmd('direct.site.save', site)
  const member = await h.cmd('member.save', {
   name: 'Listing Manager', email: 'listing-manager@stay.example', active: true, pmsRole: 'manager',
   propertyIds: [propertyId], actions: ['listing:read', 'listing.override', 'listing.prepare', 'listing.approve'],
  })
  await h.cmd('member.invite', { id: member.id })
  const cookie = await h.signIn(member.email)
  const cleaner = await h.person('ListingCleaner')
  const reviewPage = '/app/listing-reviews?home=' + propertyId
  const screen = async () => {
   const page = await h.send(reviewPage, undefined, cookie)
   assert.equal(page.status, 200)
   assert.doesNotMatch(page.text, /Other Cabin|Private Contact/)
   return page.text
  }
  const post = async (name, fields) => {
   const url = new URL(h.origin + '/app/action')
   url.search = new URLSearchParams({ name, returnTo: reviewPage }).toString()
   const response = await h.mf.dispatchFetch(url.toString(), {
    method: 'POST', headers: { origin: h.origin, cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ propertyId, ...fields }).toString(),
   })
   assert.equal(response.status, 200)
   return response.text()
  }
  const downloadRoot = revision => `/api/cabin/listing-reviews/${propertyId}/${revision}`
  const get = (path, as = cookie) => h.send(path, undefined, as)

  assert.match((await get('/app/channels', h.owner)).text, /Review channel listings/)
  const entry = await get('/app')
  assert.equal(entry.status, 303)
  assert.equal(entry.headers.get('location'), '/app/listing-reviews')
  const signIn = await get(reviewPage, '')
  assert.equal(signIn.status, 303)
  assert.equal(new URL(signIn.headers.get('location'), h.origin).searchParams.get('returnTo'), reviewPage)
  assert.equal((await get('/app/listing-reviews?home=' + other.id)).status, 404)
  assert.equal((await get(reviewPage, cleaner.cookie)).status, 403)
  await h.cmd('listing.prepare', { propertyId: other.id }, cookie, 404)
  assert.match(await screen(), /Prepare listing preview/)
  assert.match(await post('listing.override', { channel: 'airbnb', description: 'Airbnb-only lake retreat', revision: '' }), /Airbnb · override saved/)
  const before = await h.cmd('listing.prepare', { propertyId }, cookie)
  const staleUrl = downloadRoot(before.revision) + '/airbnb.json'
  assert.match(await screen(), /Shared copy from Direct bookings/)
  assert.equal((await get(staleUrl)).status, 409)

  saved = await h.cmd('direct.site.save', { ...site, revision: saved.revision, listings: [{ ...site.listings[0], description: 'New shared website copy' }] })
  assert.match((await h.cmd('listing.approve', { propertyId, revision: before.revision }, cookie, 409)).error, /Prepare a fresh preview/)
  const stalePage = await screen()
  assert.match(stalePage, /Prepare fresh preview/)
  assert.doesNotMatch(stalePage, /Approve this listing preview|Download Airbnb/)
  const freshPage = await post('listing.prepare', {})
  assert.ok(freshPage.includes(`data-page="${reviewPage}"`), 'the browser keeps the selected property after a form submission')
  const revision = freshPage.match(/name="revision" value="([^"]+)"><button type="submit">Approve this listing preview/)[1]
  assert.notEqual(revision, before.revision)
  assert.match(freshPage, /Airbnb-only lake retreat/)
  assert.match(freshPage, /New shared website copy/)
  assert.match(freshPage, /Lake access, Wi-Fi/)
  assert.match(freshPage, /4 guests/)
  assert.match(freshPage, /Quiet after 10 pm/)
  assert.match(freshPage, new RegExp('/photos/' + approved.id))
  assert.doesNotMatch(freshPage, new RegExp(privatePhoto.id))
  const root = downloadRoot(revision)
  assert.equal((await get(root + '/photos/' + approved.id)).status, 200)
  assert.equal((await get(root + '/photos/' + approved.id, '')).status, 401)
  assert.equal((await get(root + '/photos/' + privatePhoto.id)).status, 404)
  assert.equal((await get(root + '/airbnb.json')).status, 409)
  assert.equal((await get(root + '/airbnb.json', '')).status, 401)
  assert.equal((await get(root + '/airbnb.json', cleaner.cookie)).status, 403)
  assert.equal((await get(staleUrl)).status, 404)
  await h.cmd('listing.approve', { propertyId, revision: before.revision }, cookie, 409)
  assert.match(await post('listing.approve', { revision }), /Download Airbnb update/)
  await h.cmd('listing.approve', { propertyId, revision }, cookie, 409)
  const otherRoot = `/api/cabin/listing-reviews/${other.id}/${revision}`
  assert.equal((await get(otherRoot + '/airbnb.json')).status, 404)
  assert.equal((await get(otherRoot + '/photos/' + approved.id)).status, 404)

  await h.restart()
  for (const [channel, listingId] of Object.entries(listingIds)) {
   const file = await get(root + '/' + channel + '.json')
   assert.equal(file.status, 200, file.text)
   assert.match(file.headers.get('content-disposition'), /^attachment;/)
   assert.deepEqual(file.value, {
    channel, listingId, name: home.name, description: channel === 'airbnb' ? 'Airbnb-only lake retreat' : 'New shared website copy',
    photos: [{ ...approved, base64: approvedBytes.toString('base64') }],
    amenities: ['Lake access', 'Wi-Fi'], occupancy: 4, houseRules: 'Quiet after 10 pm',
   })
  }

  const withdrawn = await h.cmd('direct.site.save', { ...saved, listings: [{ propertyId, description: 'New shared website copy', photoIds: [] }] })
  assert.equal((await get(root + '/airbnb.json')).status, 409)
  assert.equal((await get(root + '/photos/' + approved.id)).status, 409)
  assert.match(await screen(), /Prepare fresh preview/)
  await h.cmd('direct.site.save', { ...saved, revision: withdrawn.revision })
  assert.equal((await get(root + '/airbnb.json')).status, 409, 'reselecting the photo still requires fresh approval')
 } finally { await h.close() }
})
