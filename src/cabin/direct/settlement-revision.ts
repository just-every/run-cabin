import { newId, type Booking, type Context } from '../model'
/** Money that moves changes nothing on site: departures and cleanings recorded for this stay stay valid. */
export function keepRecordedWork(c: Context, b: Booking) {
 const revision = b.revision
 b.revision = newId()
 if (b.guestCheckout?.bookingRevision === revision) b.guestCheckout.bookingRevision = b.revision
 for (const t of c.data.turnovers) if (t.bookingId === b.id && t.bookingRevision === revision) t.bookingRevision = b.revision
}
