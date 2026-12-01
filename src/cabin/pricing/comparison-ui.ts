import { empty, field, form, h, heading, hidden, money, panel, select } from '../ui/shared'
import { rateSlot, sameRate, type RateComparisonView, type RateObservation } from './comparison'
import { publicPriceSource } from './source'
import { channelNames } from './ui'
import type { ChannelAdjustment } from './types'

function adjustmentLabel(adjustment: ChannelAdjustment) {
  const {value, kind, includeCleaning, includeExtraGuests} = adjustment
  if (value === 0) return 'No adjustment'
  const amount = kind === 'percent' ? (Math.abs(value) / 100).toFixed(2) + '%' : money(Math.abs(value)) + ' per night'
  const fees = [includeCleaning && 'cleaning', includeExtraGuests && 'extra guests'].filter(Boolean)
  return `Configured ${amount} ${value > 0 ? 'markup' : 'markdown'}${fees.length ? ' including ' + fees.join(' and ') : ''}`
}

function rateAmounts(amounts: RateObservation['observed']) {
  return `${money(amounts.nightlyCents)} nightly · ${money(amounts.cleaningCents)} cleaning · ${money(amounts.extraGuestCents)} extra guest`
}

function priceSource(observation: RateObservation) {
  const source = publicPriceSource(observation.sourceUrl)
  return source ? `<a href="${h(source)}" rel="noreferrer">Public price source</a>` : 'Public price source unavailable'
}

export function rateComparisonPage(view: RateComparisonView) {
  const lead = heading('Direct bookings', 'Cross-channel rate comparison', 'Compare 60 nights of saved rates and fees across Direct, Airbnb, Vrbo and Booking.com.')
    + '<p><a href="/app/direct">Back to Direct bookings</a></p>'
  const comparison = view.comparison
  if (!comparison) return lead + panel('Saved rates', empty('Save a home’s booking settings in Direct bookings to compare rates.'))

  const {propertyId, revision, start, last, channels, nights, open, assignees, canObserve, canAssign} = comparison
  const params = new URLSearchParams({propertyId, from: start})
  const returnPage = 'direct/rates?' + params
  const filter = `<form method="get" action="/app/direct/rates"><label>Home<select name="propertyId">${view.choices.map(p => `<option value="${h(p.id)}"${p.id === propertyId ? ' selected' : ''}>${h(p.name)}</option>`).join('')}</select></label>${field('from', 'First night', 'date', start)}<button type="submit">Show 60 nights</button></form>`
  const revisions = nights.flatMap(({date, rates}) => rates.map(({channel, observation}) =>
    observation ? hidden('observationRevision:' + rateSlot(date, channel), observation.revision) : '')).join('')
  const observe = canObserve ? panel('Record a public price', form('direct.pricing.observe', returnPage,
    hidden('propertyId', propertyId) + hidden('homeRevision', revision) + revisions
    + `<div class="pair">${field('date', 'Night observed', 'date', start, `min="${h(start)}" max="${h(last)}"`)}${select('channel', 'Channel observed', channels.map(({channel}) => [channel, channelNames[channel]]))}</div>`
    + field('sourceUrl', 'Public price URL', 'url', '', 'maxlength="2000"')
    + `<div class="pair">${field('nightlyDollars', 'Nightly rate (USD)', 'number', '', 'min="0" step="0.01"')}${field('cleaningDollars', 'Cleaning per stay (USD)', 'number', '', 'min="0" step="0.01"')}</div>`
    + field('extraGuestDollars', 'Per extra guest per night (USD)', 'number', '', 'min="0" step="0.01"')
    + '<p>Use the public nightly rate before length-of-stay discounts, taxes and platform service fees. Enter 0 for an absent fee. Cabin saves the page address without query parameters or fragments.</p>',
    'Save observation')) : ''
  const discrepancies = panel('Open discrepancies', open.map(row => {
    const name = assignees.find(([id]) => id === row.assigneeId)?.[1]
    const assignment = canAssign ? form('direct.pricing.assign', returnPage, hidden('id', row.id)
      + hidden('revision', row.revision) + select('assigneeId', 'Follow-up assignee', assignees), 'Assign follow-up') : ''
    const link = `/app/direct/rates?${new URLSearchParams({propertyId, from: row.date})}`
    return `<article class="record"><h3>${h(channelNames[row.channel])} · <a href="${h(link)}">${h(row.date)}</a></h3><p>${name ? 'Assigned to ' + h(name) : row.assigneeId ? 'Assignee no longer available' : 'Unassigned'}</p><p>Expected when recorded: ${h(rateAmounts(row.expected))}<br>Observed: ${h(rateAmounts(row.observed))}</p><p>Recorded <time datetime="${h(row.recordedAt)}">${h(row.recordedAt.slice(0, 10))}</time> · ${priceSource(row)}</p>${assignment}</article>`
  }).join('') || empty('No open discrepancies for this home.'))
  const rows = nights.map(({date, rates}) => `<tr><th scope="row"><time datetime="${h(date)}">${h(date)}</time></th>${rates.map(({expected, observation}) => {
    let status = 'No observation'
    if (observation?.status === 'open') status = 'Open discrepancy'
    else if (observation) status = sameRate(expected, observation.observed) ? 'Matches expected' : 'New observation needed'
    return `<td>${money(expected.nightlyCents)}<br><small>${h(status)}</small>${observation ? `<details><summary>Observation</summary><p>${h(rateAmounts(observation.observed))}</p><p>${priceSource(observation)} · ${h(observation.recordedAt.slice(0, 10))}</p></details>` : ''}</td>`
  }).join('')}</tr>`).join('')
  const table = `<div class="rate-comparison-table" tabindex="0" role="region" aria-label="Expected rates by night and channel"><table><caption>Expected nightly rates in USD</caption><thead><tr><th scope="col">Night</th>${channels.map(({channel, adjustment}, i) => {
    const {cleaningCents, extraGuestCents} = nights[0].rates[i].expected
    return `<th scope="col">${h(channelNames[channel])}<br><small>${h(adjustmentLabel(adjustment))}<br>Cleaning ${money(cleaningCents)} per stay<br>${money(extraGuestCents)} per extra guest per night</small></th>`
  }).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`
  return lead + panel('Rate schedule', filter
    + '<p>Rates use the saved schedule and channel adjustments before stay discounts, taxes and platform service fees. Observations are entered by staff from public listings.</p>'
    + table) + observe + discrepancies
}
