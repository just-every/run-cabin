import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'
import { harness } from './harness.mjs'

const { settings } = JSON.parse(await readFile('deploy-demo.json', 'utf8'))
const demoOptions = { now: '2026-10-15T12:00:00Z', entry: 'tests/demo-worker.ts', assets: true, auth: { ...settings, RER_DEMO: '1' } }
const homeName = 'Laurel Ridge Cabin'
const propertyId = 'demo-home-laurel-ridge'

async function openVisitor(browser, sandbox, width, paymentRequests) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } })
  const [name, value] = sandbox.owner.split('=')
  await context.addCookies([{ name, value, url: sandbox.origin }])
  context.on('request', request => {
    const { hostname } = new URL(request.url())
    if (hostname === 'stripe.com' || hostname.endsWith('.stripe.com')) paymentRequests.push(hostname)
  })
  return context.newPage()
}

test('SITE-002: guests sign and simulate payment, closing only their demo calendar, without Stripe', { timeout: 180000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
  try {
    for (const width of [1440, 390]) {
      const visitor = await harness(demoOptions)
      try {
        const other = await harness(demoOptions)
        try {
          const paymentRequests = []
          const page = await openVisitor(browser, visitor, width, paymentRequests)
          const second = await openVisitor(browser, other, width, paymentRequests)
          try {
            await visitor.cmd('ledger.configure', { propertyId, legalEntity: 'Sample owner trust' })
            await page.goto(visitor.origin + '/app/calendar')
            await page.getByRole('link', { name: 'Book a sample stay' }).click()
            await page.getByRole('link', { name: homeName, exact: true }).click()
            const start = await page.getByLabel('Arrival', { exact: true }).inputValue()
            const end = await page.getByLabel('Checkout', { exact: true }).inputValue()
            assert.ok(start && end, 'sample listing suggests available dates')
            const search = '/book?' + new URLSearchParams({ start, end, guests: '2' })
            const calendarPath = '/app/calendar?' + new URLSearchParams({ from: start, days: '7', home: propertyId })
            const sampleStay = /Direct · Sample Guest · .*closed on/
            await second.goto(other.origin + search)
            await expect(second.getByRole('status')).toHaveText('1 available home')

            await page.getByRole('button', { name: 'Check price and availability' }).click()
            await expect(page.getByRole('heading', { name: 'Review your stay' })).toBeVisible()
            await expect(page.getByText('Payment is simulated. No card details are needed.', { exact: false })).toBeVisible()
            const name = await page.getByLabel('Full guest name').inputValue()
            assert.equal(name, 'Sample Guest')
            await page.getByLabel('Electronic signature (full name)', { exact: true }).fill(name)
            await page.getByLabel('I agree to this rental agreement and the simulated payment shown here.').check()
            await page.getByRole('button', { name: 'Sign and continue to demo payment' }).click()
            await expect(page.getByRole('heading', { name: 'Your dates are on hold' })).toBeVisible()
            const stayPath = new URL(page.url()).pathname
            await page.reload()
            await expect(page.getByRole('heading', { name: 'Your dates are on hold' })).toBeVisible()
            assert.equal((await second.goto(other.origin + stayPath)).status(), 404)

            await page.getByRole('button', { name: 'Confirm simulated payment' }).click()
            await expect(page.getByRole('heading', { name: 'Your stay is confirmed' })).toBeVisible()
            await expect(page.getByText('Payment: simulation confirmed. No money was charged.')).toBeVisible()
            const agreement = await page.request.get(new URL(await page.getByRole('link', { name: 'Download signed copy' }).getAttribute('href'), page.url()).href)
            assert.equal(agreement.status(), 200)
            assert.match(await agreement.text(), /Signed electronically by: Sample Guest/)
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))

            const stay = (await visitor.state()).direct.stays.find(row => row.demoPayment)
            assert.equal(stay.phase, 'confirmed')
            assert.equal((await visitor.send(stayPath + '/pay', {})).status, 303)
            const replayed = (await visitor.state()).direct.stays.filter(row => row.demoPayment)
            assert.deepEqual(replayed.map(row => [row.bookingId, row.paymentId, row.paymentMessageId, row.confirmationMessageId]),
              [[stay.bookingId, stay.paymentId, stay.paymentMessageId, stay.confirmationMessageId]])
            const processorFunds = await visitor.db.prepare("SELECT COUNT(*) AS count FROM cb_ledger_journals WHERE booking_id=? AND source_type='direct-payment'").bind(stay.bookingId).first()
            assert.equal(processorFunds.count, 0, 'simulated payment creates no processor journal')
            await visitor.cmd('direct.refund.prepare', { id: stay.id, kind: 'full', reason: 'Sample cancellation', evidence: 'Sample guest request' }, visitor.owner, 409)
            await visitor.cmd('direct.tax.filed', { id: stay.id, jurisdiction: 'state', reference: 'Sample filing' }, visitor.owner, 409)
            await visitor.cmd('tax.source.direct', { stayId: stay.id, confirm: 'yes' }, visitor.owner, 409)

            await page.goto(visitor.origin + calendarPath)
            await expect(page.getByTitle(sampleStay)).toBeVisible()
            await page.goto(visitor.origin + search)
            await expect(page.getByRole('status')).toHaveText('0 available homes')

            await second.goto(other.origin + calendarPath)
            await expect(second.getByTitle(sampleStay)).toHaveCount(0)
            await second.goto(other.origin + search)
            await expect(second.getByRole('status')).toHaveText('1 available home')
            assert.deepEqual(paymentRequests, [], 'no browser requests to Stripe')
            for (const sandbox of [visitor, other]) assert.equal((await sandbox.send('/__test/payment-requests')).value, 0, 'no Worker requests to Stripe')
          } finally {
            await Promise.all([page.context().close(), second.context().close()])
          }
        } finally { await other.close() }
      } finally { await visitor.close() }
    }
  } finally { await browser.close() }
})
