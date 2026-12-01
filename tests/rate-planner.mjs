import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { harness } from './harness.mjs'
import { pricingHome } from './pricing-support.mjs'

export async function ratePlannerJourney() {
  let session
  const h = await harness({
    now: '2030-01-01T17:00:00Z',
    auth: { STRIPE_TEST_SECRET_KEY: ['sk', 'test', 'syntheticplanner'].join('_') },
    outbound: async request => {
      const url = new URL(request.url)
      assert.equal(url.hostname, 'api.stripe.com')
      if (request.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
        const form = new URLSearchParams(await request.text())
        const amount = [...form].filter(([key]) => /line_items\[\d+\]\[price_data\]\[unit_amount\]/.test(key))
          .reduce((sum, [, value]) => sum + Number(value), 0)
        session = {
          id: 'synthetic_rate_planner_checkout',
          url: 'https://checkout.stripe.com/synthetic-rate-planner',
          metadata: { stayId: form.get('metadata[stayId]') },
          amount_total: amount,
        }
        return Response.json(session)
      }
      assert.equal(url.pathname, '/v1/checkout/sessions/synthetic_rate_planner_checkout')
      return Response.json({
        ...session,
        status: 'complete',
        payment_status: 'paid',
        payment_intent: { id: 'synthetic_rate_planner_payment', status: 'succeeded', amount_received: session.amount_total, currency: 'usd' },
      })
    },
  })
  try {
    const p = await pricingHome(h)
    const dates = { start: '2030-02-01', end: '2030-02-05', guests: 2 }
    await h.cmd('direct.rate.save', {
      propertyId: p.property.id, revision: p.home.revision, weekday: 'all',
      start: '2030-02-04', end: '2030-02-05', nightlyCents: 19000,
    })
    await p.refresh()
    const other = await h.cmd('property.save', { name: 'Other home', ownerName: 'Other owner', ownerEmail: 'other-owner@example.invalid', commissionBps: 2000 })
    const otherHome = await h.cmd('direct.configure', { ...p.input, propertyId: other.id, slug: 'other-home' })
    const manager = await h.cmd('member.save', {
      name: 'Rate Planner Manager', email: 'rate-planner-manager@stay.example',
      pmsRole: 'manager', propertyIds: [p.property.id], active: true,
      actions: ['finance:read', 'reservations:read', ...['upload', 'limits', 'override', 'publish', 'revise'].map(action => 'direct.planner.' + action)],
    })
    await h.cmd('member.invite', { id: manager.id })
    const managerCookie = await h.signIn(manager.email)
    const reviewer = await h.cmd('member.save', {
      name: 'Rate Planner Reviewer', email: 'rate-planner-reviewer@stay.example',
      pmsRole: 'manager', propertyIds: [p.property.id], active: true,
      actions: ['finance:read', 'reservations:read'],
    })
    await h.cmd('member.invite', { id: reviewer.id })
    const reviewerCookie = await h.signIn(reviewer.email)
    const unscopedPricing = await h.cmd('member.save', {
      name: 'Reservation Reader', email: 'planner-reservation-reader@stay.example',
      pmsRole: 'manager', propertyIds: [p.property.id], active: true,
      actions: ['reservations:read', 'direct.planner.upload'],
    })
    await h.cmd('member.invite', { id: unscopedPricing.id })
    const reservationCookie = await h.signIn(unscopedPricing.email)
    const cleaner = await h.person('RatePlannerCleaner')
    const ref = () => ({
      propertyId: p.property.id, revision: p.home.revision, draftRevision: p.home.ratePlanner?.draft?.revision ?? '',
    })
    const command = async (action, fields = {}, status = 200, cookie = managerCookie) => {
      const result = await h.cmd('direct.planner.' + action, { ...ref(), ...fields }, cookie, status)
      await p.refresh()
      return result
    }
    const post = async (action, fields, upload, expectedError) => {
      const body = upload ? new FormData() : new URLSearchParams()
      for (const [key, value] of Object.entries({ ...ref(), ...fields })) body.set(key, value)
      if (upload) body.set('rateFile', new File([upload], 'forecast.csv', { type: 'text/csv' }))
      const request = new Request(h.origin + '/app/action?name=direct.planner.' + action + '&returnTo=%2Fapp%2Fdirect', {
        method: 'POST', headers: { origin: h.origin, cookie: managerCookie }, body,
      })
      const response = await h.mf.dispatchFetch(request.url, {
        method: 'POST', headers: request.headers, body: await request.arrayBuffer(), redirect: 'manual',
      })
      const page = await response.text()
      assert.equal(response.status, 200, page)
      const error = page.match(/role="alert">([^<]+)/)?.[1]
      if (expectedError) assert.match(error ?? '', expectedError)
      else assert.equal(error, undefined, 'planner form showed an error')
      await p.refresh()
      return page
    }
    const quote = async (slug = p.home.slug, input = dates) => {
      const response = await h.send('/book/' + slug + '/quote', input)
      assert.equal(response.status, 200, response.text)
      return response.value
    }
    const baseline = await quote()
    const signedDates = { ...dates, start: '2030-02-10', end: '2030-02-11' }
    const booking = await h.send('/book/synthetic-cabin/checkout', {
      ...signedDates, homeRevision: p.home.revision, guestName: 'Planner Guest',
      email: 'planner-guest@example.invalid', signature: 'Planner Guest', consent: 'yes',
    })
    assert.equal(booking.status, 200, booking.text)
    assert.equal(session.amount_total, 25502)
    const stayPath = '/book/stay/' + booking.value.token
    const paid = await h.send(stayPath + '/refresh', {})
    assert.equal(paid.status, 200, paid.text)
    assert.equal(paid.value.stay.phase, 'confirmed')
    const signed = (await h.state()).direct.stays[0]
    const agreement = await h.send(stayPath + '/agreement')
    assert.equal(agreement.status, 200, agreement.text)

    const csv = '\uFEFFdate,rate_usd\r\n"2030-02-01","99.50"\r\n2030-02-02,310\r\n2030-02-03,220.25\r\n2030-02-10,240\r\n'
    const source = { sourceLabel: 'Synthetic <market> forecast', fileName: 'forecast.csv', csv }
    await command('upload', source, 403, cleaner.cookie)
    await command('upload', source, 403, reviewerCookie)
    await command('upload', source, 403, reservationCookie)
    await command('upload', { ...source, propertyId: other.id, revision: otherHome.revision }, 404)
    assert.deepEqual((await h.state(managerCookie)).direct.homes.map(home => home.propertyId), [p.property.id])
    await command('upload', source, 401, '')
    for (const [csv, error] of [
      ['date,rate_usd\n2030-02-29,120', /valid date/],
      ['date,rate_usd\n2030-02-01,120\n2030-02-01,120', /duplicate date/],
      ['date,rate_usd\n2030-02-01,120.999', /two decimal places/],
      ['date,rate_usd,min_stay,currency\n2030-02-01,120,3,USD', /Unsupported CSV columns: min_stay, currency/],
      ['date,rate_usd\n2030-02-01,120,GBP', /Expected 2 CSV fields; found 3/],
    ]) assert.match((await command('upload', { ...source, csv }, 400)).error, error)
    await post('upload', { sourceLabel: source.sourceLabel, csv }, csv, /rate file field only/)
    await post('upload', { sourceLabel: source.sourceLabel }, new Uint8Array([0xff]), /UTF-8 CSV/)
    assert.equal(p.home.ratePlanner, undefined)

    let page = await post('upload', { sourceLabel: source.sourceLabel }, csv)
    assert.equal(p.home.ratePlanner.draft.source.sha256, createHash('sha256').update(csv).digest('hex'))
    assert.match(page, /Nightly rate planner/)
    assert.match(page, /Synthetic &lt;market&gt; forecast · forecast\.csv/)
    assert.match(page, /aria-label="February 2030 rates"/)
    assert.match(page, /datetime="2030-02-01">1<\/time><strong>\$99\.50/)
    const reviewPage = await h.send('/app/direct', undefined, reviewerCookie)
    assert.equal(reviewPage.status, 200)
    assert.match(reviewPage.text, /Review draft rates/)
    assert.doesNotMatch(reviewPage.text, /(?:Approve and publish|Save plan limits|Save nightly override|Replace draft with CSV)/)
    assert.equal((await h.state(reservationCookie)).direct.homes[0].ratePlanner, undefined)
    assert.deepEqual(await quote(), baseline)

    const uploadRevision = p.home.ratePlanner.draft.revision
    page = await post('limits', { floorDollars: '125', ceilingDollars: '300' })
    assert.match(page, /Below floor/)
    assert.match(page, /Above ceiling/)
    assert.match(page, /2 nights are outside the plan limits/)
    assert.doesNotMatch(page, /Approve and publish rates/)
    assert.match((await command('publish', { confirm: 'yes' }, 409)).error, /2030-02-01 is below floor/)
    await command('override', { draftRevision: uploadRevision, date: '2030-02-01', overrideDollars: '155' }, 409)
    await command('override', { date: '2030-02-05', overrideDollars: '155' }, 404)
    await post('override', { date: '2030-02-01', overrideDollars: '155.75' })
    assert.match((await command('publish', { confirm: 'yes' }, 409)).error, /2030-02-02 is above ceiling/)
    page = await post('override', { date: '2030-02-02', overrideDollars: '300' })
    assert.match(page, /Current base \$180\.01/)
    assert.match(page, /\$155\.75<\/strong><small>CSV \$99\.50 · overridden/)
    assert.match(page, /Approve and publish rates/)
    assert.deepEqual(await quote(), baseline)
    await command('publish', {}, 400)
    await command('publish', { confirm: 'yes' }, 403, reviewerCookie)

    const approvedRef = ref()
    page = await post('publish', { confirm: 'yes' })
    await command('publish', { ...approvedRef, confirm: 'yes' }, 409)
    assert.match(page, /Published direct rates/)
    assert.equal(p.home.ratePlanner.draft, undefined)
    const published = await quote()
    assert.notEqual(published.homeRevision, baseline.homeRevision)
    assert.equal(published.quote.rentCents, 86600)
    assert.equal(published.quote.pricing.source, 'nightly-rate-plan')
    assert.deepEqual(published.quote.pricing.nights.map(n => n.baseCents), [15575, 30000, 22025, 19000])
    assert.deepEqual(published.quote.pricing.nights.map(n => n.floorCents), [12500, 12500, 12500, 0])
    assert.ok(published.quote.pricing.nights.slice(0, 3).every(n => n.planRevision === p.home.ratePlanner.published.revision))
    assert.ok(published.quote.pricing.nights[3].rateId, 'dates outside the plan retain their native dated rate')
    assert.equal((await quote(otherHome.slug)).quote.rentCents, 4 * 18001)
    assert.doesNotMatch(JSON.stringify(published), /forecast/)
    const activity = await h.send('/api/cabin/activity?action=direct.planner.publish&property=' + p.property.id, undefined, h.owner)
    assert.equal(activity.status, 200)
    const managerActor = (await h.state(managerCookie)).actor
    assert.deepEqual(activity.value.events.map(({ sourceRevision, result, actorId, propertyId, at }) =>
      ({ sourceRevision, result, actorId, propertyId, at })), [{
      sourceRevision: approvedRef.draftRevision, result: 'approved', actorId: managerActor.id,
      propertyId: p.property.id, at: p.home.ratePlanner.published.publishedAt,
    }])

    const stale = await h.send('/book/synthetic-cabin/checkout', { ...dates, homeRevision: baseline.homeRevision })
    assert.equal(stale.status, 409, stale.text)
    assert.match(stale.value.error, /terms changed/)
    await command('revise')
    await command('override', { date: '2030-02-01', overrideDollars: '' })
    assert.match((await command('publish', { confirm: 'yes' }, 409)).error, /below floor/)
    assert.deepEqual(await quote(), published)

    await h.cmd('direct.configure', { ...p.input, revision: p.home.revision })
    await h.restart()
    await p.refresh()
    assert.ok(p.home.ratePlanner.draft, 'booking settings and restart keep the unpublished draft')
    assert.equal((await quote()).quote.rentCents, 86600)
    const retained = (await h.state()).direct.stays[0]
    assert.deepEqual(retained.quote, signed.quote)
    assert.deepEqual(retained.signature, signed.signature)
    assert.equal((await h.send(stayPath + '/agreement')).text, agreement.text)
  } finally {
    await h.close()
  }
}
