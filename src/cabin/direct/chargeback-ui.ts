import type { Booking } from '../model'
import { hasAction } from '../permissions/policy'
import { paymentState } from '../ui/calendar-state'
import { area, field, form, h, hidden, panel, propertyName } from '../ui/shared'
import { canReadChargebacks, disputeStay, type ChargebackCase } from './chargebacks'

export interface ChargebackForm {
  name: string
  input: Record<string, unknown>
}

export function chargebackLink(actor: Parameters<typeof canReadChargebacks>[0], booking: Booking) {
  if (!canReadChargebacks(actor) || !disputeStay(booking)) return ''
  return `<a href="/app/direct?reservation=${encodeURIComponent(booking.id)}">Reservation payments</a>`
}

export function chargebackPanel(state: any, booking: Booking, rows: ChargebackCase[], failed?: ChargebackForm) {
  const page = `direct?reservation=${encodeURIComponent(booking.id)}`
  const inputs = (reason: string, dueAt: string) => area('reason', 'Dispute reason', reason, 'maxlength="2000"')
    + field('dueAt', 'Response deadline (UTC)', 'datetime-local', dueAt, 'step="0.001"')
  const entered = (name: string, fallback: string) => {
    const value = failed?.input[name]
    return typeof value === 'string' ? value : fallback
  }
  const records = rows.map(row => {
    const { packet } = row
    const path = `/api/cabin/direct/chargebacks/${encodeURIComponent(row.id)}/${encodeURIComponent(row.revision)}`
    const target = hidden('id', row.id) + hidden('revision', row.revision)
    const agreements = packet.agreements.map(a => `<pre class="agreement">${h(a.document)}</pre>`).join('')
    const messages = packet.messages.map(m => `<h5>${h(m.subject)}</h5><p>${m.direction === 'in' ? 'Received' : 'Sent'} · ${h(m.channel)} · ${h(m.at)}</p><pre class="agreement">${h(m.text)}</pre>`).join('')
    const turnovers = packet.turnovers.map(t => `<p>${h(t.at)} · ${h(t.caption)}</p><ul>${t.checks.map(c => `<li>${h(c)}</li>`).join('')}</ul><ul>${t.photos.map((p, i) => `<li><a href="${path}/photos/${encodeURIComponent(p.id)}">View turnover photo ${i + 1}</a></li>`).join('')}</ul>`).join('')
    const deadline = row.dueAt.replace('T', ' ').replace(/(?:\.000)?Z$/, ' UTC')
    const due = Date.parse(row.dueAt) <= Date.now() ? ' · Deadline passed' : ''
    const approval = row.approval
      ? `<p>Approved <time datetime="${h(row.approval.at)}">${h(row.approval.at)}</time>. <a href="${path}/packet.json">Download approved packet (JSON)</a></p>`
      : (hasAction(state.actor, 'direct.chargeback.approve') ? form('direct.chargeback.approve', page, target
        + '<label class="check"><input type="checkbox" name="confirm" value="yes" required> I reviewed this exact evidence and deadline for manual submission.</label>', 'Approve this packet') : '')
    const retry = failed?.name === 'direct.chargeback.revise' && failed.input.id === row.id
    const revisionFields = retry ? inputs(entered('reason', row.reason), entered('dueAt', row.dueAt.slice(0, -1)))
      : inputs(row.reason, row.dueAt.slice(0, -1))
    const revise = hasAction(state.actor, 'direct.chargeback.revise')
      ? `<details${retry ? ' open' : ''}><summary>Update deadline or refresh evidence</summary>${form('direct.chargeback.revise', page,
        target + revisionFields, 'Save and rebuild draft')}</details>` : ''
    return `<article class="record"><h3>${h(row.reference)}</h3><p>${h(row.reason)}</p>
      <p>Response due <time datetime="${h(row.dueAt)}">${h(deadline)}</time>${due} · ${row.status === 'draft' ? 'Needs approval' : 'Approved for manual submission'}</p>
      <details><summary>Review exact evidence</summary>
        <p>${h(packet.reservation.property)} · ${h(packet.reservation.channel)}${packet.reservation.reference ? ' · ' + h(packet.reservation.reference) : ''} · ${h(packet.reservation.start)} to ${h(packet.reservation.end)}</p>
        <h4>Signed agreements</h4>${agreements || '<p>No signed agreement in this packet.</p>'}
        <h4>Guest communication</h4>${messages || '<p>No sent or received messages in this packet.</p>'}
        <h4>Completed turnovers</h4>${turnovers || '<p>No completed turnover in this packet.</p>'}
      </details>${approval}${revise}</article>`
  }).join('')
  const retryOpen = failed?.name === 'direct.chargeback.open' && failed.input.bookingId === booking.id
  const openingFields = field('reference', 'Dispute reference', 'text', retryOpen ? entered('reference', '') : '', 'maxlength="200"')
    + (retryOpen ? inputs(entered('reason', ''), entered('dueAt', '')) : inputs('', ''))
  const open = hasAction(state.actor, 'direct.chargeback.open') ? `<details${retryOpen ? ' open' : ''}><summary>Open a chargeback case</summary>
    ${form('direct.chargeback.open', page, hidden('bookingId', booking.id) + openingFields, 'Open case and build draft')}</details>` : ''
  return panel('Payment status', `<p><a href="/app/calendar?reservation=${encodeURIComponent(booking.id)}">Back to reservation</a> · <a href="/app/direct">All direct bookings</a></p>
    <h3>${h(booking.guestName || booking.summary)} · ${h(propertyName(state, booking.propertyId))}</h3><p>${h(paymentState(state, booking).label)}</p>`)
    + panel('Chargeback cases', '<p>Review the saved evidence and deadline, then download the approved packet for manual submission to your provider. Updating the evidence or deadline requires a new approval. Private access links and codes are obscured.</p>' + records + open)
}
