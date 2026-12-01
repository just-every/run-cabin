import type { Bindings } from '../../auth.server'
import { need } from '../model'
import type { DirectStay } from './types'

/** The private stay is the demo checkout. A guest's explicit confirmation records a local receipt. */
export function demoPaymentReceipt(env: Bindings, stay: DirectStay, now: string) {
 need(env.RER_DEMO === '1' && stay.demoPayment && !stay.restored, 'Demo payment is unavailable', 404)
 if (!stay.paymentId) {
  need(stay.phase === 'held', 'This stay is no longer awaiting payment', 409)
  need(now < stay.holdUntil, 'The hold on your dates has ended. Choose your dates again.', 409)
 }
 return { id: 'demo-payment-' + stay.id }
}
