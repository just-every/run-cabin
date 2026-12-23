import type { Booking,Context } from '../model'
import type { DirectStay } from './types'
import type { Refund } from './refund-types'
import { accessBlocked } from '../agreements/records'
import { offers } from '../promotions/store'
import { allocationTerms } from '../properties/terms'
const dollars=(cents:number)=>`USD ${(cents/100).toFixed(2)}`
/** What else moves when this refund is approved, saved with the plan for whoever decides. */
export async function refundEffects(c:Context,s:DirectStay,b:Booking,r:Pick<Refund,'kind'|'amounts'>):Promise<string[]>{
 const rows:string[]=[],live=b.status==='confirmed',price=b.lifecycle?.price,lowers=['rent','full'].includes(r.kind)&&!!price&&!b.lifecycle?.outcome,tax=r.amounts.taxes.reduce((n,t)=>n+t.amountCents,0)
 rows.push(!live?'The stay is already cancelled. Only money changes.'
  :`The stay goes on. Its nights stay booked, and the rental agreement${accessBlocked(c.data,b.id)?' (still waiting for a signature or guest check)':', door code'} and scheduled guest messages stay as they are.${r.kind==='full'?' To end the stay, cancel it in Reservations.':''}`)
 if(lowers)rows.push(`The saved price goes from ${dollars(price!.totalCents)} to ${dollars(Math.max(0,price!.totalCents-r.amounts.totalCents))}.`)
 if(s.email)rows.push('The guest is emailed a receipt for the refund.')
 if(allocationTerms(c.data,b).allocation)rows.push(`The owners’ statement names the refund of ${dollars(r.amounts.totalCents)} without deducting it. The monthly ledger close deducts it. A statement already sent stays as it is.`)
 else rows.push(`The owner’s statement is reduced by ${dollars(r.amounts.totalCents)}${r.kind==='deposit'?'':tax?`, less the ${dollars(tax)} of lodging tax in it and the management commission on the rest`:', less the management commission on it'}. A statement already sent stays as it is; the next one shows the refund.`)
 if(lowers&&(await offers(c)).some(o=>o.bookingId===b.id&&['draft','sent','checkout'].includes(o.status)))rows.push('An open offer for this stay lapses. Prepare it again if it should still stand.')
 return rows
}
