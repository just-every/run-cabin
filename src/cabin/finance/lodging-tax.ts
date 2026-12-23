import type { Context,Data } from '../model'
import type { DirectStay } from '../direct/types'
import type { PromotionOffer } from '../promotions/types'
import type { Payout } from './types'
import { stays } from '../direct/store'
import { offers,promotionRows } from '../promotions/store'

type Offer=Pick<PromotionOffer,'id'|'paymentId'|'bookingId'|'amountCents'|'taxCents'|'appliedAt'|'refund'>
type Stay=Pick<DirectStay,'paymentId'|'bookingId'|'demoPayment'|'quote'|'refunds'|'deposit'>
type Records=Pick<Data,'payouts'|'bookings'|'statements'>
/** The lodging tax inside guest payments, read only from what Cabin holds itself: the quote a guest signed and
 * paid, an accepted paid extra, a refund made through Cabin, or a direct reservation's saved price.
 * Undefined means Cabin cannot know, which is never the same as zero. */
export interface TaxBook {
 /** Signed like the payout line: positive when collected, negative when it went back to the guest. */
 payout(p:Payout):number|undefined
 /** What a refund made through Cabin returned, and the lodging tax inside it. */
 refund(id:string):{paymentId:string;totalCents:number;taxCents:number}|undefined
}
const sum=(rows:{amountCents:number}[])=>rows.reduce((n,r)=>n+r.amountCents,0)
const retainedTax=(o:Offer)=>o.refund?Math.round(o.taxCents*o.refund.retainedCents/o.amountCents):o.taxCents

export function taxBook(data:Records,direct:Stay[],extras:Offer[]):TaxBook{
 const approvedAt=new Map(data.statements.map(s=>[s.id,s.approval?.at??'']))
 // Money already in a statement keeps its place, so a later payment never moves a frozen share.
 const order=(p:Payout)=>(p.statementId?'0'+(approvedAt.get(p.statementId)??''):'1')+p.date+p.id
 const lines=(keep:(p:Payout)=>unknown)=>data.payouts.filter(p=>p.match==='matched'&&keep(p)).sort((a,b)=>order(a)<order(b)?-1:1)
 const separated=new Map<string,number>()
 for(const s of data.statements)if(s.status==='approved'&&s.source==='imported'&&s.taxCents!==undefined){
  for(const id of s.payoutIds??[])separated.set(id,-sum(s.lines.filter(l=>l.category==='tax'&&l.payoutId===id)))
 }
 const refunds=new Map<string,{paymentId:string;totalCents:number;taxCents:number;at:string}>()
 for(const s of direct)for(const r of s.refunds??[])if(!['draft','cancelled','failed'].includes(r.status))refunds.set(r.id,{paymentId:r.paymentId,totalCents:r.amounts.totalCents,taxCents:sum(r.amounts.taxes),at:r.completedAt??r.requestedAt??r.createdAt})
 for(const o of extras)if(o.paymentId&&o.refund?.amountCents)refunds.set(o.id,{paymentId:o.paymentId,totalCents:o.refund.amountCents,taxCents:o.taxCents-retainedTax(o),at:o.refund.completedAt??o.refund.requestedAt??''})

 /** A returned line is known when it is exactly one refund made through Cabin. */
 function returned(p:Payout,paymentId:string){
  const open=[...refunds.values()].filter(r=>r.paymentId===paymentId).sort((a,b)=>a.at.localeCompare(b.at))
  for(const line of lines(l=>l.grossCents<0&&(l.paymentId??paymentId)===paymentId&&l.bookingId===p.bookingId)){
   const i=open.findIndex(r=>r.totalCents===-line.grossCents),match=i<0?undefined:open.splice(i,1)[0]
   if(line.id===p.id)return match&&-match.taxCents
  }
  return undefined
 }
 /** Every payment of a reservation carries the same share of its saved tax; the last one closes it to the cent. */
 function fromPrice(p:Payout):number|undefined{
  const b=data.bookings.find(b=>b.id===p.bookingId),price=b?.lifecycle?.price
  if(!b||b.channel!=='direct'||!price)return undefined
  const added=extras.filter(o=>o.bookingId===b.id&&o.appliedAt),total=price.totalCents-added.reduce((n,o)=>n+(o.refund?.retainedCents??o.amountCents),0),tax=price.taxCents-added.reduce((n,o)=>n+retainedTax(o),0)
  if(tax<0)return undefined
  const own=lines(l=>l.bookingId===b.id&&l.source==='stripe'&&!extras.some(o=>o.paymentId&&o.paymentId===l.paymentId))
  if(p.grossCents<0){
   // Only a payment returned whole is known: it returns all the tax it brought.
   const back=own.filter(l=>l.paymentId===p.paymentId),paid=back.find(l=>l.grossCents===-p.grossCents)
   const share=p.paymentId&&back.length===2&&paid?fromPrice(paid):undefined
   return share===undefined?undefined:-share
  }
  let received=0,counted=0
  for(const l of own.filter(l=>l.grossCents>0)){
   received+=l.grossCents;if(received>total)return undefined
   const share=separated.get(l.id)??Math.max(0,Math.min(l.grossCents,Math.round(tax*received/total)-counted))
   counted+=share;if(l.id===p.id)return share
  }
  return undefined
 }
 function payout(p:Payout):number|undefined{
  if(p.source!=='stripe'||p.match!=='matched'||!p.bookingId||!p.grossCents)return undefined
  const extra=extras.find(o=>o.paymentId&&o.paymentId===p.paymentId)
  if(extra)return p.grossCents<0?returned(p,extra.paymentId!):p.grossCents===extra.amountCents?extra.taxCents:undefined
  const stay=direct.find(s=>s.bookingId===p.bookingId&&s.paymentId&&!s.demoPayment)
  if(!stay)return fromPrice(p)
  // A damage charge is not rent and carries no lodging tax.
  if(p.paymentId&&p.paymentId===stay.deposit?.id)return 0
  if(p.paymentId&&p.paymentId!==stay.paymentId)return undefined
  if(p.grossCents<0)return returned(p,stay.paymentId!)
  return p.grossCents===stay.quote.totalCents?sum(stay.quote.taxes):undefined
 }
 return {payout,refund:id=>refunds.get(id)}
}
export const contextTaxBook=async (c:Context)=>taxBook(c.data,await stays(c.db),await offers(c))
export const storedTaxBook=async (db:D1Database,data:Records)=>taxBook(data,await stays(db),await promotionRows<PromotionOffer>(db,'promotionOffers'))
