import { type Booking, type Context, newId } from '../model'
import { homeSettings } from '../homes'
import { localDay, when, zoneAbbr, instant } from '../clock'
import { ownerRecords, policyFor } from './records'
// A home whose settings say so emails its owner when a guest stay is booked,
// moved or cancelled, in the same commit as the change (sent by notify.ts).
// The email carries dates only; the owner portal decides who may see the guest.
const booked = (b?: Booking) => b && b.status === 'confirmed' && (b.kind ?? 'stay') === 'stay' ? b : undefined
export async function ownerBookingMail(c: Context) {
 const lines = new Map<string, { bookingId: string; change: string; before: string }[]>()
 const add = (propertyId: string, bookingId: string, change: string, before = '') => lines.set(propertyId, [...lines.get(propertyId) ?? [], { bookingId, change, before }])
 const dates = (b: Booking) => {
  const s = homeSettings(c, b.propertyId), start = `${b.start.slice(0, 10)}T${b.arrivalTime ?? s.checkInTime}`, end = `${b.end.slice(0, 10)}T${b.departureTime ?? s.checkOutTime}`
  return `from ${when(start)} to ${when(end)} (${zoneAbbr(instant(start, s.timeZone), s.timeZone)})`
 }
 const earlier = new Map(c.before.bookings.map(b => [b.id, b]))
 for (const b of c.data.bookings) {
  if (b.restorePaused || b.source === 'migration' || b.end.slice(0, 10) < localDay(Date.parse(c.now), homeSettings(c, b.propertyId).timeZone)) continue
  const was = booked(earlier.get(b.id)), now = booked(b)
  if (was && now && was.propertyId === now.propertyId) { if (dates(was) !== dates(now)) add(b.propertyId, b.id, `Moved: ${dates(now)}`, ` It was ${dates(was)}.`); continue }
  if (was) add(was.propertyId, b.id, `Cancelled: ${dates(was)}`)
  if (now) add(now.propertyId, b.id, `Booked: ${dates(now)}`)
 }
 const homes = c.data.properties.filter(p => lines.has(p.id) && homeSettings(c, p.id).ownerBookingMail)
 if (!homes.length) return
 const { policies } = await ownerRecords(c.db)
 for (const p of homes) {
  if (policyFor(policies, p).calendarVisibility === 'hidden') continue
  const changes = lines.get(p.id)!, one = changes.length === 1
  c.data.notices.push({ id: newId(), revision: newId(), propertyId: p.id, memberId: '', email: p.ownerEmail, kind: 'owner', recordId: one ? changes[0].bookingId : p.id, subject: `${p.name} · ${one ? changes[0].change : `${changes.length} booking changes`}`, text: `Hi ${p.ownerName},\n\n${p.name}:\n${changes.map(l => `${l.change}.${l.before}`).join('\n')}`, status: 'pending', detail: null, createdAt: c.now, sentAt: null })
 }
}
