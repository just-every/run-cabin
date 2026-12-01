import type { Data } from '../../model'
import type { Payout } from '../types'

/** Late OTA refunds are reviewed separately from the receipts that funded the allocation. */
export function isAllocatedRefund(allocations:Data['financialAllocations'],payout:Payout){
 return payout.source!=='stripe'&&payout.match==='matched'&&payout.grossCents<0&&allocations.some(a=>
  a.kind==='revenue'&&a.status==='approved'&&a.bookingId===payout.bookingId&&a.propertyId===payout.propertyId&&!a.sourceIds.includes(payout.id))
}
