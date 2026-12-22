import { h, form, hidden, field, area, money, badge } from '../ui/shared'
import type { DirectStay } from './types'

/** Rent for a booking that ran past its end, next to refunds because it is the same kind of money. */
export function latePanel(s: DirectStay, state: any) {
 if (!s.paymentId || s.demoPayment) return ''
 const rows = (s.lateCharges ?? []).map(l => `<li>${h(l.start)} to ${h(l.end)}: ${money(l.rentCents)} rent${l.totalCents > l.rentCents ? ` and ${money(l.totalCents - l.rentCents)} tax` : ''} ${badge(l.status)}<br>${h(l.reason)}${l.error ? `<br><strong>${h(l.error)}</strong>` : ''}</li>`).join('')
 const open = s.phase === 'confirmed' && s.customerId && s.paymentMethod && !state.managed && !s.restored
 const charge = open ? `<details><summary>Charge a late day as rent</summary><p>Takes rent for the days after ${h((s.lateCharges ?? []).filter(l => l.status !== 'failed').map(l => l.end).sort().at(-1) ?? s.end)} from the guest’s saved card at the listing’s rate for those dates, with the taxes of this booking. The damage deposit is not touched. The guest gets a receipt.</p>${form('direct.late.charge', 'direct', hidden('id', s.id) + field('end', 'Day the booking really ended', 'date') + field('rentDollars', 'Other rent agreed with the guest (USD, before tax; leave empty for the listing’s rate)', 'number', '', 'min="0.01" step="0.01"').replace(' required', '') + area('reason', 'Reason the guest will read') + '<label class="check"><input type="checkbox" name="confirm" value="yes" required>Charge the guest’s card now.</label>', 'Charge the late day')}</details>` : ''
 return rows || charge ? `<section><h3>Late days</h3>${rows ? `<ul>${rows}</ul>` : ''}${charge}</section>` : ''
}
