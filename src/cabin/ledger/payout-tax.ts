import type { Context } from '../model'
import type { Payout } from '../finance/types'
import { contextTaxBook,postedShares,type TaxBook } from '../finance/lodging-tax'
import { offers } from '../promotions/store'
import { stays } from '../direct/store'
import { contextJournals,post } from './store'
import { debit as dr,credit as cr,type Account,type Journal } from './types'

export const TAX_SOURCES=['tax','lodging-tax','lodging-tax-adjustment']
const pair=(from:Account,to:Account,n:number)=>n>0?[dr(from,n),cr(to,n)]:[dr(to,-n),cr(from,-n)]
const net=(rows:Journal[],account:Account)=>rows.flatMap(j=>j.lines).filter(l=>l.account===account).reduce((n,l)=>n+l.creditCents-l.debitCents,0)
const standing=(rows:Journal[])=>{const reversed=new Set(rows.map(j=>j.reversalOf));return new Map(rows.filter(j=>!reversed.has(j.id)).map(j=>[j.sourceKey,j]))}
/** A journal can only be added where its stay still belongs to the home. */
const inPlace=(c:Context,j:Journal)=>c.data.ledgerSettings.some(s=>s.propertyId===j.propertyId)&&c.data.bookings.some(b=>b.id===j.bookingId&&b.propertyId===j.propertyId)

/** A payout no payment journal announced credits the owner in full. Move the lodging tax Cabin knows inside it to tax payable,
 * unless an approved close froze that credit or an approved split already set the tax apart. */
export async function openPayoutTax(c:Context){
 const rows=await contextJournals(c),live=standing(rows),keys=new Set(rows.map(j=>j.sourceKey)),closes=c.data.statements.filter(s=>s.status==='approved'&&s.close)
 const frozen=(j:Journal)=>closes.some(s=>s.propertyId===j.propertyId&&(s.close!.journals.some(r=>r.id===j.id)||s.month>j.effectiveDate.slice(0,7)&&s.close!.cutoff>=j.postedAt))
 const split=new Set(c.data.financialAllocations.filter(a=>a.kind==='revenue'&&a.status==='approved').flatMap(a=>a.sourceIds))
 const open=c.data.payouts.flatMap(p=>{
  const journal=live.get('payout:'+p.id)
  return journal&&p.source==='stripe'&&p.match==='matched'&&p.grossCents&&!keys.has('payout-tax:'+p.id)&&!split.has(p.id)&&inPlace(c,journal)&&!frozen(journal)?[{p,journal}]:[]
 })
 if(!open.length)return
 const direct=await stays(c.db),extras=await offers(c)
 const announced=(p:Payout)=>direct.some(s=>s.bookingId===p.bookingId&&s.paymentId)||!!p.paymentId&&(extras.some(o=>o.paymentId===p.paymentId)||rows.some(j=>j.sourceKey.startsWith('collection:')&&j.sourceId===p.paymentId&&j.bookingId===p.bookingId))
 const own=open.filter(({p})=>!announced(p)).sort((a,b)=>b.p.grossCents-a.p.grossCents);if(!own.length)return
 const book=await contextTaxBook(c)
 for(const {p,journal} of own){
  // Money that went back returns no more tax than the ledger set apart for its payment.
  const shares=postedShares(rows),held=c.data.payouts.filter(o=>o.bookingId===p.bookingId&&book.payment(o)===book.payment(p)).reduce((n,o)=>n+(shares.get(o.id)??0),0),cents=Math.max(book.payout(p)??0,-held)
  if(!cents)continue
  const ended=await c.db.prepare('SELECT 1 FROM cb_ledger_periods WHERE month=?').bind(journal.effectiveDate.slice(0,7)).first()
  await post(c,{sourceKey:'payout-tax:'+p.id,propertyId:journal.propertyId,bookingId:journal.bookingId,ownerKey:journal.ownerKey,legalEntity:journal.legalEntity,effectiveDate:ended?c.now.slice(0,10):journal.effectiveDate,sourceType:'payout-tax',sourceId:p.id,sourceRevision:p.revision,lines:pair('ownerLiability','taxes',cents)})
 }
}
/** Tax evidence recorded for the same stay posts the liability as a receivable. The payout already paid it, so it counts once. */
export async function payoutTaxSources(c:Context){
 const rows=await contextJournals(c),byId=new Map(rows.map(j=>[j.id,j]))
 for(const bookingId of new Set(rows.filter(j=>j.sourceType==='payout-tax').map(j=>j.bookingId))){
  const own=rows.filter(j=>j.bookingId===bookingId),of=(...types:string[])=>own.filter(j=>types.includes((byId.get(j.reversalOf??'')??j).sourceType))
  const bridges=own.filter(j=>j.sourceKey.startsWith(`payout-tax-source:${bookingId}:`)),last=own.filter(j=>j.sourceType==='payout-tax').at(-1)!
  const due=Math.max(0,Math.min(-net(of(...TAX_SOURCES),'receivable'),net(of('payout-tax'),'taxes')))-net(bridges,'receivable')
  if(!due||!inPlace(c,last))continue
  await post(c,{sourceKey:`payout-tax-source:${bookingId}:${bridges.length}`,propertyId:last.propertyId,bookingId,ownerKey:last.ownerKey,legalEntity:last.legalEntity,effectiveDate:c.now.slice(0,10),sourceType:'direct-tax-allocation',sourceId:last.sourceId,sourceRevision:last.sourceRevision,lines:pair('taxes','receivable',due)})
 }
}
/** Lodging tax inside these payouts that the ledger already holds as tax payable. A split must not set it apart twice. */
export async function postedPayoutTax(c:Context,book:TaxBook,payouts:Payout[]){
 const rows=await contextJournals(c),live=standing(rows),shares=postedShares(rows),extras=await offers(c)
 const announced=(p:Payout)=>{
  const extra=extras.find(o=>o.paymentId&&o.paymentId===p.paymentId)
  return !!p.paymentId&&(live.has('direct-payment:'+p.paymentId)||live.has('direct-late:'+p.paymentId))||!!extra&&[...live.values()].some(j=>j.sourceId===extra.id&&j.sourceType.startsWith('promotion-owner-'))
 }
 return payouts.reduce((n,p)=>n+(shares.get(p.id)??(announced(p)?book.payout(p)??0:0)),0)
}
