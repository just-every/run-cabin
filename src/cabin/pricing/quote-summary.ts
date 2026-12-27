import type { DirectHome, Quote } from '../direct/types'
import { addDays } from '../inventory'
import { h, money } from '../ui/shared'

export function stayDates(start: string, end: string) {
  return `Arrival <strong>${h(start.slice(0, 10))}</strong> · Checkout <strong>${h(end.slice(0, 10))}</strong>`
}

// A quotation can predate the pricing planner, or even dated rates. Only use
// the night's final price when it is present. Older savings can be stay-wide.
function quotedNights(q: Quote) {
  const unavailable = '<p>Nightly breakdown unavailable. Use the recorded rent below.</p>'
  if (!Number.isInteger(q.nights) || q.nights < 1 || Date.parse(q.end) - Date.parse(q.start) !== q.nights * 86_400_000) return unavailable
  const priced = q.pricing?.nights
  const rates = priced ?? q.nightlyRates
  const rows = rates ?? Array.from({ length: q.nights }, (_, i) => ({
    date: addDays(q.start, i), amountCents: q.nightlyCents,
  }))
  if (rows.length !== q.nights || rows.some((night, i) =>
    night.date !== addDays(q.start, i) || !Number.isSafeInteger(night.amountCents))) return unavailable
  const sum = rows.reduce((total, night) => total + night.amountCents, 0)
  const saving = q.coupon?.discountCents ?? q.discountCents ?? 0
  if (sum !== q.rentCents && sum - saving !== q.rentCents) return unavailable
  const lines = rows.map(({ date, amountCents }, i) => {
    const night = priced?.[i]
    const dated = night ? !!night.rateId : amountCents !== q.nightlyCents
    const source = night?.planRevision ? 'Published plan' : dated ? 'Dated rate'
      : night || !rates ? 'Regular rate' : 'Saved rate'
    const base = night && night.baseCents !== amountCents ? ` (base ${money(night.baseCents)})` : ''
    const regular = dated && Number.isSafeInteger(q.nightlyCents) && (night?.baseCents ?? amountCents) !== q.nightlyCents
      ? ` · regular ${money(q.nightlyCents)}` : ''
    return `<li>${h(date)} · ${source}${base} · <strong>${money(amountCents)}</strong>${regular}</li>`
  }).join('')
  const discount = sum !== q.rentCents ? `<li>${q.coupon ? 'Coupon' : 'Stay discount'} −${money(saving)}</li>` : ''
  const list = `<ul>${lines}${discount}</ul>`
  return q.nights > 7 ? `<details><summary>Nightly prices (${q.nights} nights)</summary>${list}</details>` : list
}

/** A retained version must be readable without consulting today's home settings. */
export function quoteNights(q: Quote) {
  const title = `${q.nights} ${q.nights === 1 ? 'night' : 'nights'} · ${q.guests} ${q.guests === 1 ? 'guest' : 'guests'}`
  return `<p>${stayDates(q.start, q.end)}<br>${title} · Checkout day is excluded.</p>${quotedNights(q)}`
}

export const petTerms = '<p class="muted">Pet terms are not itemized here. Confirm whether pets are allowed and whether a fee applies.</p>'

export function savedQuote(q: Quote) {
  return `${quoteNights(q)}<dl class="facts"><dt>Rent</dt><dd>${money(q.rentCents)}</dd>
    <dt>Cleaning</dt><dd>${money(q.cleaningCents)}</dd>
    <dt>Extra guests</dt><dd>${money(q.extraGuestCents)}</dd>
    ${q.taxes.map(t => `<dt>Tax (${t.bps / 100}%)</dt><dd>${money(t.amountCents)} · ${h(t.label)}</dd>`).join('')}
    <dt>Total · USD</dt><dd><strong>${money(q.totalCents)}</strong></dd></dl>${petTerms}`
}

export function directPreview(q: Quote, home: DirectHome) {
  const subtotal = q.rentCents + q.cleaningCents + q.extraGuestCents
  const extra = q.guests - home.includedGuests
  const explain = q.pricing?.homeRevision === home.revision && extra > 0 &&
    extra * home.extraGuestCents * q.nights === q.extraGuestCents
    ? `<p>${extra} extra ${extra === 1 ? 'guest' : 'guests'} × ${q.nights} ${q.nights === 1 ? 'night' : 'nights'} × ${money(home.extraGuestCents)} = ${money(q.extraGuestCents)}.</p>` : ''
  const taxes = q.taxes.map(t => `<li>${h(t.label)} (${t.bps / 100}%) +${money(t.amountCents)}</li>`).join('')
  return `${quoteNights(q)}
    <p>Rent ${money(q.rentCents)} · cleaning ${money(q.cleaningCents)} · extra guests ${money(q.extraGuestCents)}.</p>${explain}
    <p>Rent and fees ${money(subtotal)}${taxes ? ' before tax' : ' · no tax added'}.</p>${taxes ? `<ul>${taxes}</ul>` : ''}
    <p><strong>Guest total ${money(q.totalCents)} USD</strong> · No pet fee included.</p>
    <details><summary>Estimate an optional pet fee</summary>
      <p>Try one fee for the whole stay.${taxes ? ' The estimate applies the tax rates above to rent and all fees.' : ''} Clear the amount to remove it. Nothing is saved and pet approval is separate.</p>
      <div data-pet-estimate="${subtotal}" data-taxes="${h(JSON.stringify(q.taxes.map(t => [t.label, t.bps])))}">
        <label>Pet fee per stay (USD before tax)<input type="number" min="0" step="0.01" autocomplete="off" placeholder="Optional"></label>
        <div aria-live="polite" aria-atomic="true"></div>
      </div>
    </details><script src="/stay-preview.js" type="module"></script>`
}
