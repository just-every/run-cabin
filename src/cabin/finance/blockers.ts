import type { Booking } from '../model'
import { dollars } from './statement-notes'
import type { Payout } from './types'

/** Names the one payout line or booking that keeps a statement from being made, as the owner of the month knows it. */
export const payoutLine = (p: Payout) => `${p.source} ${p.reference} (${p.date}, ${dollars(p.netCents)})`
export const bookingLine = (b: Booking) => `${b.guestName || b.summary}, ${b.start.slice(0, 10)} to ${b.end.slice(0, 10)} (${b.channel} ${b.lifecycle?.sourceId ?? b.channelRef ?? b.uid})`
export const listed = <T>(rows: T[], line: (row: T) => string) => rows.map(line).join('; ')

/** Payouts that no stay has claimed yet. */
export const unmatchedLines = (rows: Payout[]) => rows.filter(p => p.match !== 'matched' || !p.bookingId)
/** Stays that ended in the month for which no payout line and no money received is on record. */
export const unpaidStays = (bookings: Booking[], propertyId: string, month: string, paid: (b: Booking) => boolean) =>
 bookings.filter(b => b.propertyId === propertyId && b.status === 'confirmed' && b.kind !== 'block' && b.channel !== 'ical' && b.end.startsWith(month) && !paid(b))
