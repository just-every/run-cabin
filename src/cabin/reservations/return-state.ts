import type { Booking, Data } from '../model'
import { guestCheckoutAt } from '../portal/checkout'
import type { DirectStay } from '../direct/types'

/** When the guest actually left or brought the item back, from whichever record says so. Undefined while it is recorded as not back. */
export function returnedAt(data: Pick<Data, 'turnovers'>, b: Booking, direct?: Pick<DirectStay, 'checkedOutAt'>): string | undefined {
 if (b.notBack) return undefined
 return guestCheckoutAt(b) ?? direct?.checkedOutAt ??
  data.turnovers.find(t => t.bookingId === b.id && t.bookingRevision === b.revision && !['cancelled', 'draft'].includes(t.status) && t.checkedOut)?.checkedOut?.at
}

/** Messages about a stay that is still to come or still running stop once it has ended; thanks and invitations wait for an overdue return. */
export function messagePast(rule: string, b: Booking, returned: string | undefined) {
 if (returned && ['checkin', 'arrival', 'checkout'].includes(rule)) return 'The stay has already ended'
 if (b.notBack && ['review', 'repeat'].includes(rule)) return 'Recorded as not back yet'
 return undefined
}
