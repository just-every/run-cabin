import type { DirectStay } from '../direct/types'
import type { PromotionOffer } from '../promotions/types'
import type { CollectionPlan } from '../direct/collection-types'
import { paidLate } from '../direct/late-types'
import { stays } from '../direct/store'
import { promotionRows } from '../promotions/store'
import { collectionPlans } from '../direct/collection-store'

/** A card payment Cabin itself took. Rent, a late day, a captured damage charge, a paid extra and a
 * scheduled collection each have their own Stripe payment intent on the same stay. */
export interface OwnPayment { paymentId:string; bookingId:string; kind:'stay'|'late'|'damage'|'extra'|'collection' }
interface Sources {
 stays?:Pick<DirectStay,'paymentId'|'bookingId'|'deposit'|'lateCharges'>[]
 offers?:Pick<PromotionOffer,'paymentId'|'bookingId'>[]
 plans?:Pick<CollectionPlan,'bookingId'|'jobs'>[]
}
export function paymentsOf(data:Sources):OwnPayment[]{
 const rows:OwnPayment[]=[]
 for(const s of data.stays??[]){
  if(s.paymentId)rows.push({paymentId:s.paymentId,bookingId:s.bookingId,kind:'stay'})
  for(const l of paidLate(s))rows.push({paymentId:l.paymentId!,bookingId:s.bookingId,kind:'late'})
  if(s.deposit?.id&&s.deposit.capturedCents)rows.push({paymentId:s.deposit.id,bookingId:s.bookingId,kind:'damage'})
 }
 for(const o of data.offers??[])if(o.paymentId)rows.push({paymentId:o.paymentId,bookingId:o.bookingId,kind:'extra'})
 for(const p of data.plans??[])for(const a of p.jobs.flatMap(j=>j.attempts))if(a.outcome==='succeeded'&&a.providerId)rows.push({paymentId:a.providerId,bookingId:p.bookingId,kind:'collection'})
 return rows
}
export async function ownPayments(db:D1Database){
 return paymentsOf({stays:await stays(db),offers:await promotionRows<PromotionOffer>(db,'promotionOffers'),plans:await collectionPlans(db)})
}
