import type { Context,Data } from '../model'
import type { DirectStay } from '../direct/types'
import type { PromotionOffer } from '../promotions/types'
import type { Payout } from './types'
import type { Journal } from '../ledger/types'
import { contextJournals } from '../ledger/store'
import { stays } from '../direct/store'
import { paidLate,type LateCharge } from '../direct/late-types'
import { offers,promotionRows } from '../promotions/store'

type Offer=Pick<PromotionOffer,'id'|'paymentId'|'bookingId'|'amountCents'|'taxCents'|'appliedAt'|'refund'>
type Stay=Pick<DirectStay,'paymentId'|'bookingId'|'demoPayment'|'quote'|'refunds'|'deposit'|'lateCharges'>
type Records=Pick<Data,'payouts'|'bookings'|'statements'>
/** The lodging tax inside guest payments, read only from what Cabin holds itself: the quote a guest signed and
 * paid, an accepted paid extra, a refund made through Cabin, or a direct reservation's saved price.
 * Undefined means Cabin cannot know, which is never the same as zero. */
export interface TaxBook {
 /** Signed like the payout line: positive when collected, negative when it went back to the guest. */
 payout(p:Payout):number|undefined
 /** The payment a payout line belongs to, the same for its refunds. */
 payment(p:Payout):string
 /** What a refund made through Cabin returned, and the lodging tax inside it. */
 refund(id:string):{paymentId:string;totalCents:number;taxCents:number}|undefined
}
const sum=(rows:{amountCents:number}[])=>rows.reduce((n,r)=>n+r.amountCents,0)
const retainedTax=(o:Offer)=>o.refund?Math.round(o.taxCents*o.refund.retainedCents/o.amountCents):o.taxCents

export function taxBook(data:Records,direct:Stay[],extras:Offer[],posted:Map<string,number>):TaxBook{
 const approvedAt=new Map(data.statements.map(s=>[s.id,s.approval?.at??'']))
 // What a statement or the ledger already set apart stays, so a later payment or price never moves it.
 const separated=new Map(posted),corrected=new Map<string,number>()
 const order=(p:Payout)=>(p.statementId?'0'+(approvedAt.get(p.statementId)??''):separated.has(p.id)?'1':'2')+p.date+p.id
 const lines=(keep:(p:Payout)=>unknown)=>data.payouts.filter(p=>p.match==='matched'&&keep(p)).sort((a,b)=>order(a)<order(b)?-1:1)
 for(const s of data.statements)if(s.status==='approved'&&s.source==='imported'&&s.taxCents!==undefined){
  for(const id of s.payoutIds??[])separated.set(id,-sum(s.lines.filter(l=>l.category==='tax'&&l.payoutId===id)))
  for(const l of s.lines)if(l.category==='tax'&&l.statementId){
   const paid=data.payouts.filter(p=>p.statementId===l.statementId&&p.bookingId===l.bookingId&&p.grossCents>0)
   if(paid.length===1)corrected.set(paid[0].id,(corrected.get(paid[0].id)??0)-l.amountCents)
  }
 }
 for(const [id,cents] of corrected)separated.set(id,cents)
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
 /** A late day goes back at Stripe, which names no tax. The line that completes the return of the whole charge returns all of it. */
 function returnedLate(p:Payout,late:LateCharge){
  let back=0
  for(const l of lines(l=>l.grossCents<0&&l.paymentId===p.paymentId&&l.bookingId===p.bookingId)){back-=l.grossCents;if(l.id===p.id)return back===late.totalCents?late.rentCents-late.totalCents:undefined}
  return undefined
 }
 const ownLines=(bookingId:string)=>lines(l=>l.bookingId===bookingId&&l.source==='stripe'&&!extras.some(o=>o.paymentId&&o.paymentId===l.paymentId))
 /** Only a payment of a direct reservation that went back whole is known: it returns all the tax it brought. */
 function returnedWhole(p:Payout){
  const back=ownLines(p.bookingId!).filter(l=>!p.paymentId||l.paymentId===p.paymentId)
  return p.grossCents<0&&back.length===2?back.find(l=>l.grossCents===-p.grossCents):undefined
 }
 /** Every payment of a reservation carries the same share of its saved tax; the last one closes it to the cent. */
 function fromPrice(p:Payout):number|undefined{
  const b=data.bookings.find(b=>b.id===p.bookingId),price=b?.lifecycle?.price
  if(!b||b.channel!=='direct'||!price)return undefined
  const added=extras.filter(o=>o.bookingId===b.id&&o.appliedAt),total=price.totalCents-added.reduce((n,o)=>n+(o.refund?.retainedCents??o.amountCents),0),tax=price.taxCents-added.reduce((n,o)=>n+retainedTax(o),0)
  if(tax<0)return undefined
  if(p.grossCents<0){
   const paid=returnedWhole(p),share=paid&&fromPrice(paid)
   return share===undefined?undefined:-share
  }
  let received=0,counted=0
  for(const l of ownLines(b.id).filter(l=>l.grossCents>0)){
   received+=l.grossCents;const set=separated.get(l.id)
   // The saved price no longer says what a guest owes after a cancellation, so what is kept has no known tax.
   if(set===undefined&&(received>total||b.lifecycle!.outcome||b.status==='cancelled'))return undefined
   const share=set??Math.max(0,Math.min(l.grossCents,Math.round(tax*received/total)-counted))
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
  const late=p.paymentId?paidLate(stay).find(l=>l.paymentId===p.paymentId):undefined
  if(late)return p.grossCents<0?returnedLate(p,late):p.grossCents===late.totalCents?late.totalCents-late.rentCents:undefined
  if(p.paymentId&&p.paymentId!==stay.paymentId)return undefined
  if(p.grossCents<0)return returned(p,stay.paymentId!)
  return p.grossCents===stay.quote.totalCents?sum(stay.quote.taxes):undefined
 }
 function payment(p:Payout){
  if(p.paymentId)return p.paymentId
  const paid=direct.find(s=>s.bookingId===p.bookingId&&s.paymentId&&!s.demoPayment)?.paymentId;if(paid)return paid
  const whole=returnedWhole(p);return whole?.paymentId??whole?.id??p.id
 }
 return {payout,payment,refund:id=>refunds.get(id)}
}
/** The tax each payout's own journal holds as tax payable, unless that journal was reversed. */
export function postedShares(rows:Journal[]){
 const reversed=new Set(rows.map(j=>j.reversalOf))
 return new Map(rows.filter(j=>j.sourceType==='payout-tax'&&!j.reversalOf&&!reversed.has(j.id)).map(j=>[j.sourceId,j.lines.filter(l=>l.account==='taxes').reduce((n,l)=>n+l.creditCents-l.debitCents,0)]))
}
export const contextTaxBook=async (c:Context)=>taxBook(c.data,await stays(c.db),await offers(c),postedShares(await contextJournals(c)))
export async function storedTaxBook(db:D1Database,data:Records){
 const {results}=await db.prepare("SELECT data FROM cb_ledger_journals WHERE source_type='payout-tax' OR reversal_of IN (SELECT id FROM cb_ledger_journals WHERE source_type='payout-tax')").all<{data:string}>()
 return taxBook(data,await stays(db),await promotionRows<PromotionOffer>(db,'promotionOffers'),postedShares(results.map(r=>JSON.parse(r.data))))
}
