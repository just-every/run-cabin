import { instant } from '../clock'
import type { Booking, HomeSettings } from '../model'

export function guestCheckoutAt(booking: Booking) {
  const checkout = booking.guestCheckout
  return checkout?.bookingRevision === booking.revision ? checkout.at : undefined
}

export function checkoutAvailable(booking: Booking, settings: HomeSettings, now = Date.now()) {
  return booking.status === 'confirmed' && !booking.cancelled && (booking.kind ?? 'stay') === 'stay'
    && now >= instant(`${booking.start.slice(0, 10)}T${booking.arrivalTime ?? settings.checkInTime}`, settings.timeZone)
}
