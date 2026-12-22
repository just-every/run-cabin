import { form, h, hidden, manager, memberName } from '../ui/shared'
import { atHome } from '../ui/ops'
import { homeSettings } from '../homes'
import { times } from '../inbox/schedule'
import { returnedAt } from './return-state'

/** What Cabin knows about the actual end of a stay, and the two ways to record it. */
export function returnPanel(s: any, b: any) {
 if (b.status !== 'confirmed') return ''
 const { checkin, checkout } = times({ data: s }, b), now = Date.now()
 if (now < checkin) return ''
 const at = returnedAt(s, b, s.direct?.stays?.find((d: any) => d.bookingId === b.id)), zone = homeSettings(s, b.propertyId).timeZone
 const known = b.notBack
  ? `<p class="notice"><strong>Not back yet</strong> · recorded ${h(atHome(s, b.propertyId, b.notBack.at))} · ${h(b.notBack.note)}</p>`
  : at ? `<p>Ended ${h(atHome(s, b.propertyId, at))}. Checkout reminders have stopped.</p>` : '<p>No actual end is recorded. Messages follow the planned dates.</p>'
 const ref = hidden('id', b.id)
 const returned = at ? '' : form('reservation.returned', 'reservations', ref + `<label>When it ended (${h(zone)}; leave empty for now)<input name="at" type="datetime-local"></label>`, 'Record as returned')
 const overdue = b.notBack || now < checkout ? '' : `<details><summary>It is not back</summary><p class="muted">The damage hold is then not released by the clock, and the owner is told before the card processor’s own hold runs out.</p>${form('reservation.notBack', 'reservations', ref + '<label>What you know<input name="note" required maxlength="1000"></label>', 'Record as not back')}</details>`
 return `<section><h3>Return</h3>${known}${manager(s) ? returned + overdue : ''}</section>`
}
