import { type Booking, type Context, manager, need, property, text } from '../model'
import { instant } from '../clock'
import { homeSettings } from '../homes'
import { times } from '../inbox/schedule'
import { arrival, timeLabel } from '../direct/presentation'
import { saveStay, stays } from '../direct/store'
import { returnedAt } from './return-state'

const paidStay = async (c: Context, b: Booking) => (await stays(c.db)).find(s => s.bookingId === b.id && s.phase === 'confirmed')

function open(c: Context, id: unknown) {
 manager(c.actor)
 const b = c.data.bookings.find(r => r.id === text(id, 'booking ID'))
 need(b && b.status === 'confirmed' && (b.kind ?? 'stay') === 'stay', 'Booking not found', 404)
 property(c, b.propertyId)
 return b
}

/** The one record of a stay's actual end. Its messages, guest page and damage hold follow it. */
export async function recordReturn(c: Context, b: Booking, value?: unknown) {
 const direct = await paidStay(c, b), home = homeSettings(c, b.propertyId)
 need(!returnedAt({ turnovers: [] }, b, direct), 'The end of this stay is already recorded', 409)
 const given = value === undefined || value === '' ? c.now : text(value, 'time of return', 40)
 // A form sends the home's own clock; an agent may send an exact instant.
 const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(given) ? instant(given, home.timeZone) : Date.parse(given)
 const checkin = direct ? arrival(direct, home) : times(c, b).checkin
 need(Number.isFinite(at), 'Give the return as a date and time')
 need(at >= checkin, `This guest checks in ${timeLabel(new Date(checkin).toISOString(), home.timeZone)}. Record the return after that.`, 409)
 need(at <= Date.parse(c.now), 'The time of return cannot be in the future')
 b.guestCheckout = { at: new Date(at).toISOString(), bookingRevision: b.revision, by: c.actor.id }
 delete b.notBack
 if (direct) { direct.checkedOutAt = b.guestCheckout.at; saveStay(c, direct) }
 c.entityId = b.id
 return { booking: b, direct }
}

export async function returnCommand(c: Context, name: string, p: Record<string, unknown>) {
 if (name === 'reservation.returned') return (await recordReturn(c, open(c, p.id), p.at)).booking
 if (name !== 'reservation.notBack') return undefined
 const b = open(c, p.id), note = text(p.note, 'what you know about the overdue return', 1000), direct = await paidStay(c, b)
 need(Date.parse(c.now) >= (Date.parse(direct?.departureAt ?? '') || times(c, b).checkout), 'This stay has not reached its planned end', 409)
 b.notBack = { at: c.now, by: c.actor.id, note }
 // Correcting a return that was recorded by mistake also stops the damage hold's clock.
 delete b.guestCheckout
 if (direct?.checkedOutAt) { delete direct.checkedOutAt; saveStay(c, direct) }
 c.entityId = b.id
 return b
}
