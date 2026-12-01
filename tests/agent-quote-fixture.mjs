import { homeDay } from './home-calendar.mjs'

export const agentQuoteConfig = propertyId => ({
  propertyId, enabled: true, slug: 'pine-ridge-cabin', description: 'Synthetic cabin', agreement: 'Quiet after 10 pm',
  nightlyCents: 15000, cleaningCents: 5000, extraGuestCents: 0, includedGuests: 2, maxGuests: 4, minNights: 1, maxNights: 28,
  minGapNights: 0, depositCents: 0, releaseHours: 0, taxBps: 0, countyTaxBps: 0,
})

export default function prepare({ now }) {
  return { values: { quoteDates: { start: homeDay(15, 'UTC', now), end: homeDay(18, 'UTC', now) } } }
}
