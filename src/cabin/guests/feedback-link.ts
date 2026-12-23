import type { Bindings } from '../../auth.server'
import type { Booking, Data, GuestMessage } from '../model'
import { times } from '../inbox/schedule'
import { guestCheckoutAt } from '../portal/checkout'

export const FEEDBACK_DAYS = 14
const encoder = new TextEncoder()

export function completedStay(data: Pick<Data, 'homeSettings'>, booking: Booking, now: number) {
 return booking.status === 'confirmed' && (booking.kind ?? 'stay') === 'stay' &&
  !booking.restorePaused && !booking.guestErasedAt && !booking.notBack && (!!guestCheckoutAt(booking) || times({ data }, booking).checkout <= now)
}

// The capability is scoped to the dispatched request, stay dates and current recipient.
function scope(booking: Booking, message: GuestMessage) {
 return encoder.encode(JSON.stringify(['cabin:stay-feedback', message.id, message.createdAt,
  booking.id, booking.propertyId, booking.start, booking.end, booking.departureTime,
  booking.guestEmail, booking.guestPhone, booking.channel, booking.channelRef, booking.channelAccountId]))
}

const key = (env: Bindings, usage: 'sign' | 'verify') => crypto.subtle.importKey('raw',
 encoder.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [usage])

export async function feedbackLink(env: Bindings, booking: Booking, message: GuestMessage) {
 const mac = await crypto.subtle.sign('HMAC', await key(env, 'sign'), scope(booking, message))
 const signature = Array.from(new Uint8Array(mac), byte => byte.toString(16).padStart(2, '0')).join('')
 return new URL(`/stay-feedback/${message.id}/${signature}`, env.AUTH_ORIGIN).href
}

export function feedbackExpired(message: GuestMessage, now: number) {
 const sentAt = Date.parse(message.sentAt ?? '')
 return !Number.isFinite(sentAt) || now >= sentAt + FEEDBACK_DAYS * 86_400_000
}

export async function verifyFeedbackLink(env: Bindings, booking: Booking, message: GuestMessage, signature: Uint8Array<ArrayBuffer>) {
 return crypto.subtle.verify('HMAC', await key(env, 'verify'), signature, scope(booking, message))
}
