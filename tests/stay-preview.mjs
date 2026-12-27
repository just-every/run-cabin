import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { chromium, expect } from '@playwright/test'
import { build } from 'esbuild'
import { homeDay } from './home-calendar.mjs'

// Serve the rendered host panels and their actual browser module, with no
// action handler. This comparison must be possible without saving a booking.
export async function stayPreviewJourney() {
 const bundle = await build({
  stdin: {resolveDir: process.cwd(), contents: `
   export { quote } from './src/cabin/direct/rules'
   export { pricingPreview } from './src/cabin/pricing/ui'
   export { reservationBody } from './src/cabin/ui/calendar-detail'
  `},
  bundle: true, platform: 'node', format: 'esm', write: false,
 })
 const { quote, pricingPreview, reservationBody } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
 const zone = 'America/New_York', now = Date.now()
 const day = n => homeDay(30 + n, zone, now)
 const propertyId = 'birch', policy = {name:'Example', retainedBps:0, noShowBps:10000, freeUntil:null}
 const home = {propertyId, revision:'winter', nightlyCents:15425, cleaningCents:6615, extraGuestCents:1731,
  includedGuests:2, maxGuests:4, minNights:2, maxNights:14, taxLabel:'Lodging tax', taxBps:625,
  countyTaxLabel:'County tax', countyTaxBps:275, cancellationPolicy:policy, depositCents:0}
 const saved = quote(home, [], {start:day(0), end:day(3), guests:4}, day(-30))
 const price = {rentCents:46275, feesCents:17001, taxCents:5695, totalCents:68971}
 const booking = {id:'stay', revision:'first', propertyId, kind:'stay', status:'confirmed', source:'request',
  start:day(0), end:day(3), channel:'direct', guestName:'Stay A', lifecycle:{method:'direct', price, policy}}
 const current = {...home, revision:'spring', pricing:{revision:'rates', savedAt:day(-1), floorCents:0, weeklyBps:0, monthlyBps:0, channels:{}},
  rates:[{id:'new-rate', start:day(0), end:day(3), weekday:null, nightlyCents:22200},
    {id:'spring-night', start:day(4), end:day(5), weekday:null, nightlyCents:20150}]}
 const state = {properties:[{id:propertyId, name:'Birch Hollow'}], bookings:[booking], homeSettings:[{propertyId,timeZone:zone,checkInTime:'16:00',checkOutTime:'10:00'}],
  direct:{homes:[current], stays:[{bookingId:booking.id, propertyId, phase:'confirmed', quote:saved}]},
  tasks:[], turnovers:[], connections:[], feeds:[], codes:[], readinessPlans:[], readinessRecords:[]}
 const before = structuredClone(state)
 const adjacent = quote(current, state.bookings, {start:day(3), end:day(7), guests:4}, day(-30))
 const record = reservationBody(state, booking)
 const preview = pricingPreview(state, {pricingPreview:true, propertyId, quote:adjacent})
 assert.deepEqual(state, before)
 const script = await readFile(new URL('../public/stay-preview.js', import.meta.url))
 const server = createServer((req, res) => {
  if (req.method !== 'GET') return res.writeHead(405).end()
  if (req.url === '/stay-preview.js') return res.writeHead(200, {'Content-Type':'text/javascript'}).end(script)
  if (req.url === '/calendar' || req.url === '/direct') return res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(req.url === '/calendar' ? record : preview)
  res.writeHead(404).end()
 })
 let browser
 try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({headless:true, executablePath:process.env.CABIN_CHROMIUM || undefined})
  const page = await browser.newPage()
  await page.goto(origin + '/calendar')
  const body = page.locator('body')
  await expect(body).toContainText(`Arrival ${day(0)} · Checkout ${day(3)}`)
  await expect(body).toContainText(`${day(2)} · Regular rate · $154.25`)
  await expect(body).not.toContainText('$222.00')
  await expect(body).toContainText('Pet terms are not itemized')
  await expect(body).toContainText('Total · USD$689.71')
  await page.getByText('Amend guest, dates, home or price', {exact:true}).click()
  const checkout = page.getByLabel('Checkout', {exact:true})
  await checkout.fill(day(2))
  const changes = page.getByRole('group', {name:'Change preview · not saved'})
  await expect(changes).toContainText(`Removes the night of ${day(2)}`)
  await expect(changes).toContainText(`3 nights → 2 nights · last night ${day(1)}`)
  await expect(changes).toContainText('Rent, fees and tax unchanged · $689.71 total')
  await page.getByLabel('Rent (USD)').fill('308.50')
  await expect(changes).toContainText('Proposed total $689.71 → $535.46')
  await page.getByRole('button', {name:'Discard unsaved edits'}).click()
  await expect(checkout).toHaveValue(day(3))
  await expect(page.getByLabel('Rent (USD)')).toHaveValue('462.75')
  await page.goto(origin + '/direct')
  const fresh = page.getByRole('article', {name:'Channel price result'})
  await expect(fresh).toContainText(`${day(4)} · Dated rate · $201.50`)
  await expect(fresh).toContainText(`${day(5)} · Regular rate · $154.25`)
  // 3 × $154.25 + $201.50 + $66.15 + 8 × $17.31 = $868.88 before tax.
  await expect(fresh).toContainText('Lodging tax (6.25%) +$54.31')
  await expect(fresh).toContainText('County tax (2.75%) +$23.89')
  await expect(fresh).toContainText('Guest total $947.08')
  await fresh.getByText('Estimate an optional pet fee').click()
  const fee = fresh.getByLabel('Pet fee per stay (USD before tax)')
  assert.equal(await fee.evaluate(input => input.form === null), true)
  await fee.fill('27.50')
  // $896.38 + $56.02 + $24.65. Rounding the fee's taxes separately adds a cent.
  await expect(fresh).toContainText('Estimated total with pet $977.05')
  await fee.fill('')
  await expect(fresh).not.toContainText('$977.05')
  await expect(fresh).toContainText('Guest total $947.08')
 } finally {
  await browser?.close()
  server.close()
 }
}
