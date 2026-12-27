import { homeDay } from './home-calendar.mjs'

/** Conformance fixture: each round gets its own homes, paid stays and channel payout, made through the owner's and the guest's own HTTP doors. */
export default async function prepare({ request, origin, cookie, phase: round }) {
  const phase = round.replaceAll(':', '-')
  const send = async (path, body, headers = {}) => {
    const response = await request(new URL(path, origin).href, { method: body ? 'POST' : 'GET', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) })
    const value = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(`Native fixture ${path} returned HTTP ${response.status}: ${value.error ?? ''}`)
    return value
  }
  const command = async (name, input) => (await send('/api/cabin/command', { name, input }, { Cookie: cookie })).result
  const state = () => send('/api/cabin/state', undefined, { Cookie: cookie })
  const address = name => [name, 'stay.example'].join('@')
  // Checkout rejects past arrivals, and an immediate return needs check-in to have passed.
  // Give the whole round one local day, even if midnight falls during a checkout request.
  const now = Date.now(), eastern = 'America/New_York'
  const zone = homeDay(0, eastern, now) === homeDay(0, eastern, now + 2 * 3_600_000) ? eastern : 'Pacific/Honolulu'
  const day = days => homeDay(days, zone, now)
  const home = async name => {
    const row = await command('property.save', { name: `${name} (${phase})`, ownerName: 'Morgan Reed', ownerEmail: address('synthetic-cabin-host'), commissionBps: 1500 })
    await command('ledger.configure', { propertyId: row.id, legalEntity: 'Synthetic trust' })
    return row.id
  }
  if ((await state()).direct.homes.length === 0) await command('direct.stripe.save', { mode: 'test', key: 'sk_test_synthetic' })
  const stay = async name => {
    const propertyId = await home(name), slug = `${name}-${phase}`.toLowerCase()
    await command('home.settings', { propertyId, address: '12 Synthetic Way', timeZone: zone, checkInTime: '00:00', checkOutTime: '00:00', checklist: ['Check it'], photosRequired: 1, doorCode: false })
    const listing = await command('direct.configure', { propertyId, enabled: true, slug, description: 'A synthetic listing.', nightlyCents: 20000, cleaningCents: 0, extraGuestCents: 0, includedGuests: 2, maxGuests: 4, minNights: 1, maxNights: 14, minGapNights: 0, depositCents: 25000, releaseHours: 48, taxLabel: '', taxBps: 0, countyTaxLabel: '', countyTaxBps: 0, agreement: 'Handle with care.', requireIdentity: false })
    const booked = await send(`/book/${slug}/checkout`, { start: day(0), end: day(1), guests: 1, homeRevision: listing.revision, guestName: 'Alex Example', email: address('synthetic-cabin-guest'), signature: 'Alex Example', consent: 'yes' })
    await send(`/book/stay/${booked.token}/refresh`, {})
    const paid = (await state()).direct.stays.find(row => row.id === booked.id)
    if (paid?.deposit?.status !== 'requires_capture') throw new Error('Native fixture stay has no held deposit')
    return paid.bookingId
  }
  // A deposit is settled only once its stay has ended.
  const ended = async name => { const id = await stay(name); await command('reservation.returned', { id }); return id }
  const channelHome = await home('Channel'), reference = `HM${phase.replaceAll('-', '').toUpperCase()}`
  // The payout's reference names two stays, so Cabin leaves the choice open.
  const event = (month, uid) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;VALUE=DATE:2026${month}10\r\nDTEND;VALUE=DATE:2026${month}12\r\nSUMMARY:Reserved\r\nEND:VEVENT\r\n`
  const draft = await command('calendar.prepare', { propertyId: channelHome, channel: 'airbnb', calendar: `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${event('04', reference + '-1')}${event('05', reference + '-2')}END:VCALENDAR` })
  await command('calendar.approve', { id: draft.id, revision: draft.revision })
  return { values: { month: {
    slug: `drafted-${phase}`, start: day(20), end: day(23), late: day(2),
    lateBooking: await stay('Late'), damageBooking: await ended('Damage'), releaseBooking: await ended('Release'),
    channelHome, channelBooking: (await state()).bookings.find(row => row.propertyId === channelHome && row.start.startsWith('2026-04')).id,
    csv: `Date,Type,Confirmation code,Currency,Gross earnings,Host service fee,Amount,Payout ID,Transaction ID\n2026-04-13,Reservation,${reference},USD,100.00,5.00,95.00,BATCH-${phase},synthetic-${phase}\n`,
  } } }
}
