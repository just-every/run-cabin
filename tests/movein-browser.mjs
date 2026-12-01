import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
import { harness } from './harness.mjs'

const folder = 'tests/fixtures/movein/lodgify'
const h = await harness({ assets: true, now: '2026-10-17T12:00:00Z' })
let browser
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CABIN_CHROMIUM,
    args: ['--no-sandbox', '--use-mock-keychain', '--password-store=basic'] })
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } })
    try {
      const [name, value] = h.owner.split('=')
      await context.addCookies([{ name, value, url: h.origin }])
      const page = await context.newPage()
      await page.goto(h.origin + '/app/import')
      const preview = page.getByRole('button', { name: 'Preview Lodgify import' })
      await expect(preview).toBeDisabled()
      await page.getByLabel('Lodgify cutover date').fill('2026-10-17')
      await page.getByLabel('Lodgify CSV files').setInputFiles(
        ['reservations.csv', 'listings.csv', 'opening.csv', 'cabin-cutover-lodgify.csv'].map(name => `${folder}/${name}`))
      await page.getByRole('button', { name: 'Map CSV columns' }).click()
      const reservations = page.getByRole('group', { name: 'reservations.csv' })
      await expect(reservations.getByRole('combobox', { name: 'Report type' })).toHaveValue('reservations')
      const email = reservations.getByRole('combobox', { name: 'Guest email', exact: true })
      await expect(email).toHaveValue('Email')
      await email.selectOption('Contact email')
      const listings = page.getByRole('group', { name: 'listings.csv' })
      await listings.getByRole('combobox', { name: 'Report type' }).selectOption('listings')
      for (const [field, heading] of Object.entries({
        'Listing ID': 'Rental number', 'Listing name': 'Rental label', 'Owner name': 'Managed by',
        'Owner email': 'Owner inbox', 'Commission percent': 'Management rate',
      })) await listings.getByRole('combobox', { name: field, exact: true }).selectOption(heading)
      const balances = page.getByRole('group', { name: 'opening.csv' })
      await balances.getByRole('combobox', { name: 'Report type' }).selectOption('balances')
      for (const [field, heading] of Object.entries({
        'Balance ID': 'Cutover reference', 'Listing ID': 'Rental number', 'Owner email': 'Payee',
        'Opening balance': 'Unpaid at cutover', 'As of': 'Statement cutoff',
      })) await balances.getByRole('combobox', { name: field, exact: true }).selectOption(heading)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Mapping fits at ${width}px`)
      await preview.click()
      const review = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Lodgify move-in' }) }).first()
      await expect(review.getByRole('heading', { name: 'Lodgify move-in' })).toBeVisible()
      await expect(review.getByRole('region', { name: 'Columns excluded from import' })).toContainText('Nights')
      await review.getByText('Guests · 3', { exact: true }).click()
      await expect(review.getByText('parker@guest.example', { exact: true })).toBeVisible()
      assert.equal((await h.state()).properties.length, 0)
      await page.getByRole('button', { name: 'Import accepted records' }).click()
      await expect(review.getByText('Totals match', { exact: true })).toBeVisible()
      const job = (await h.state()).importJobs[0]
      assert.equal(job.status, 'imported')
      assert.equal(job.reconciliation.destination.ownerBalanceCents, 127549)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Review fits at ${width}px`)
      await h.cmd('import.provider.undo', { id: job.id })
      console.log(`Lodgify mapping, preview, approval and undo passed at ${width}px`)
    } finally { await context.close() }
  }
} finally {
  if (browser) await browser.close()
  await h.close()
}
