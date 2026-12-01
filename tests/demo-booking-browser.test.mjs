import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'
import { harness } from './harness.mjs'

const { settings } = JSON.parse(await readFile('deploy-demo.json', 'utf8'))
const demoOptions = { now: '2026-10-15T12:00:00Z', entry: 'tests/demo-worker.ts', assets: true, auth: { ...settings, RER_DEMO: '1' } }
const homeName = 'Laurel Ridge Cabin'
const propertyId = 'demo-home-laurel-ridge'

test('SITE-002: guests sign and simulate payment, closing only their demo calendar, without Stripe', { timeout: 180000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
  try {
    for (const width of [1440, 390]) {
      const visitor = await harness(demoOptions)
      try {
        const other = await harness(demoOptions)
        const context = await browser.newContext({ viewport: { width, height: 1000 } })
        try {
          const paymentRequests = []
          const ownerCookie = async sandbox => {
            const [name, value] = sandbox.owner.split('=')
            await context.addCookies([{ name, value, url: sandbox.origin }])
          }
          await ownerCookie(visitor)
          const calendar = await context.newPage()
          await calendar.goto(visitor.origin + '/app/calendar')
          const bookingLink = calendar.getByRole('link', { name: 'Book a sample stay' })
          await expect(bookingLink).toBeVisible()

          const guest = await browser.newContext({ viewport: { width, height: 1000 } })
          guest.on('request', request => {
            const { hostname } = new URL(request.url())
            if (hostname === 'stripe.com' || hostname.endsWith('.stripe.com')) paymentRequests.push(hostname)
          })
          try {
            const page = await guest.newPage()
            await page.goto(new URL(await bookingLink.getAttribute('href'), calendar.url()).href)
            await page.getByRole('link', { name: homeName, exact: true }).click()
            const start = await page.getByLabel('Arrival', { exact: true }).inputValue()
            const end = await page.getByLabel('Checkout', { exact: true }).inputValue()
            assert.ok(start && end, 'sample listing suggests available dates')
            const search = '/book?' + new URLSearchParams({ start, end, guests: '2' })
            const calendarPath = '/app/calendar?' + new URLSearchParams({ from: start, days: '7', home: propertyId })
            const second = await guest.newPage()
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

            await calendar.goto(visitor.origin + calendarPath)
            const stayBar = calendar.getByTitle(/Direct · Sample Guest · .*closed on/)
            await expect(stayBar).toBeVisible()
            await second.goto(visitor.origin + search)
            await expect(second.getByRole('status')).toHaveText('0 available homes')

            await ownerCookie(other)
            await calendar.goto(other.origin + calendarPath)
            await expect(stayBar).toHaveCount(0)
            await second.goto(other.origin + search)
            await expect(second.getByRole('status')).toHaveText('1 available home')
          } finally { await guest.close() }
          assert.deepEqual(paymentRequests, [], 'no browser requests to Stripe')
          for (const sandbox of [visitor, other]) assert.equal((await sandbox.send('/__test/payment-requests')).value, 0, 'no Worker requests to Stripe')
        } finally { await context.close(); await other.close() }
      } finally { await visitor.close() }
    }
  } finally { await browser.close() }
})
