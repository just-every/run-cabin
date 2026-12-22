import type { Bindings } from '../../auth.server'
import { type Actor, type Context, integer, manager, need, newId, text } from '../model'
import { mutate } from '../storage'
import { deliverGuestMessages } from '../inbox/deliver'
import { addDays } from '../inventory'
import { homeSettings } from '../homes'
import { lifecycle, quotedPrice } from '../reservations/history'
import { paymentEnv } from './deposit'
import { arrival, decimalUnits } from './presentation'
import { unsettled } from './refund-calculation'
import { keepRecordedWork } from './settlement-revision'
import { lateLedger } from './settlement-ledger'
import { lateReceipt } from './settlement-receipts'
import { addedNightRent, day } from './rules'
import { DIRECT_SYSTEM, homes, saveStay, stay } from './store'
import { createLatePayment, customerPayments } from './stripe'
import type { DirectStay } from './types'
import { LATE_RESULT, type LateCharge } from './late-types'

const waiting = (charge: LateCharge) => ['requested', 'uncertain'].includes(charge.status)

/** Late nights cost the listing's own dated rate, or the rent agreed with the guest, plus the taxes of the original booking. */
export async function lateQuote(c: Context, s: DirectStay, input: Record<string, unknown>) {
 const b = c.data.bookings.find(b => b.id === s.bookingId), home = (await homes(c.db)).find(h => h.propertyId === s.propertyId)
 need(b && home, 'Booking not found', 404)
 const start = [b.end.slice(0, 10), ...(s.lateCharges ?? []).filter(l => l.status !== 'failed').map(l => l.end)].sort().at(-1)!, end = day(input.end)
 need(end > start, `This booking is already charged up to ${start}. Give the later day on which it ended.`, 409)
 const nights = (Date.parse(end) - Date.parse(start)) / 86_400_000
 need(nights <= 30, 'Charge at most 30 late days at once')
 const agreed = input.rentDollars ? decimalUnits(input.rentDollars, 'late rent') : input.rentCents
 const rentCents = agreed === undefined || agreed === '' ? Array.from({ length: nights }, (_, i) => addedNightRent(home, addDays(start, i))).reduce((n, cents) => n + cents, 0) : integer(Number(agreed), 'late rent cents', 1, 100_000_000)
 const taxes = s.quote.taxes.map(t => ({ jurisdiction: t.jurisdiction, label: t.label, bps: t.bps, amountCents: Math.floor((rentCents * t.bps + 5000) / 10000) }))
 return { start, end, nights, rentCents, taxes, totalCents: rentCents + taxes.reduce((n, t) => n + t.amountCents, 0) }
}
export async function lateCommand(env: Bindings, actor: Actor, name: string, input: Record<string, unknown>) {
 if (name !== 'direct.late.charge') return undefined
 manager(actor); need(!actor.isAgent, 'A human manager must approve a charge', 403)
 const id = text(input.id, 'stay ID')
 await reconcileLateCharges(env, id)
 const { s, charge } = await mutate(env.DB, actor, 'direct.late.requested', async c => {
  const s = await stay(c.db, id), b = c.data.bookings.find(b => b.id === s.bookingId)
  need(s.phase === 'confirmed' && s.paymentId && !s.demoPayment && !s.restored && b && b.status === 'confirmed' && !b.guestErasedAt, 'A confirmed booking paid by card is required', 409)
  need(s.customerId && s.paymentMethod, 'This booking has no saved card. Ask the guest to pay the late day another way.', 409)
  need(Date.parse(c.now) >= arrival(s, homeSettings(c, s.propertyId)), 'A late day can be charged only after the stay has started', 409)
  need(!unsettled(s), 'Reconcile the pending refund before charging a late day', 409)
  need(!s.lateCharges?.some(waiting), 'An earlier late charge has no confirmed result yet. Refresh the stay before charging again.', 409)
  const charge: LateCharge = { id: newId(), ...await lateQuote(c, s, input), reason: text(input.reason, 'reason for the late charge', 1000), status: 'requested', requestedAt: c.now, requestedBy: actor.id }
  ;(s.lateCharges ??= []).push(charge)
  c.data.approvals.push({ id: newId(), kind: 'direct-late', recordId: charge.id, revision: charge.id, actorId: actor.id, at: c.now })
  saveStay(c, s)
  return { s, charge }
 })
 let payment: unknown
 try {
  payment = await createLatePayment(paymentEnv(env, s), { id, chargeId: charge.id, customer: s.customerId!, paymentMethod: s.paymentMethod!, amountCents: charge.totalCents })
 } catch (error) {
  // A refusal by the card is final; anything else may have reached Stripe and is looked up, never sent twice.
  const refused = Number((error as { status?: number }).status) < 500
  await settle(env, id, charge.id, row => { row.status = refused ? 'failed' : 'uncertain'; row.error = (error as Error).message })
  throw error
 }
 // If saving this answer is interrupted, the next refresh finds the payment at Stripe.
 await accept(env, id, charge.id, payment)
 await deliverGuestMessages(env)
 return stay(env.DB, id)
}
const settle = (env: Bindings, id: string, chargeId: string, change: (row: LateCharge) => void) => mutate(env.DB, DIRECT_SYSTEM, 'direct.late.settled', async c => {
 const s = await stay(c.db, id), row = s.lateCharges!.find(l => l.id === chargeId)!
 if (waiting(row)) { change(row); saveStay(c, s) }
})
async function accept(env: Bindings, id: string, chargeId: string, p: any) {
 await mutate(env.DB, DIRECT_SYSTEM, LATE_RESULT, async c => {
  const s = await stay(c.db, id), row = s.lateCharges!.find(l => l.id === chargeId)!
  if (row.status === 'succeeded') return
  need(p?.id && p.status === 'succeeded' && p.amount_received === row.totalCents && p.currency === 'usd' && p.metadata?.lateChargeId === row.id, 'Stripe has not confirmed this exact late charge', 502)
  Object.assign(row, { status: 'succeeded', paymentId: p.id, completedAt: c.now }); delete row.error
  const b = c.data.bookings.find(b => b.id === s.bookingId)!, price = lifecycle(b).price ??= quotedPrice(s)
  price.rentCents += row.rentCents; price.taxCents += row.totalCents - row.rentCents; price.totalCents += row.totalCents
  keepRecordedWork(c, b)
  await lateLedger(c, s); lateReceipt(c, s, row); saveStay(c, s)
 })
}
/** Looks for the outcome of an interrupted charge at Stripe. A day without any trace there means that it never happened. */
export async function reconcileLateCharges(env: Bindings, id: string) {
 const s = await stay(env.DB, id), open = s.restored ? undefined : s.lateCharges?.find(waiting)
 if (!open) return
 const found = (await customerPayments(paymentEnv(env, s), s.customerId!)).find(p => p.metadata?.lateChargeId === open.id)
 if (found?.status === 'succeeded') await accept(env, id, open.id, found)
 else if (Date.now() - Date.parse(open.requestedAt) > 24 * 3_600_000) await settle(env, id, open.id, row => { row.status = 'failed'; row.error = 'Stripe has no completed payment for this charge.' })
}
