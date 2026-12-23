import type { Context } from '../model'
import type { Payout } from '../finance/types'
import type { TaxBook } from '../finance/lodging-tax'
import { offers } from '../promotions/store'
import { contextJournals,post } from './store'
import { debit as dr,credit as cr,type Account,type Journal } from './types'

export const TAX_SOURCES=['tax','lodging-tax','lodging-tax-adjustment']
const pair=(from:Account,to:Account,n:number)=>n>0?[dr(from,n),cr(to,n)]:[dr(to,-n),cr(from,-n)]
const net=(rows:Journal[],account:Account)=>rows.flatMap(j=>j.lines).filter(l=>l.account===account).reduce((n,l)=>n+l.creditCents-l.debitCents,0)

/** A payout no payment journal announced credits the owner in full. Move the lodging tax Cabin knows inside it to tax payable. */
export async function payoutTax(c:Context,p:Payout,book:TaxBook,effectiveDate:string){
 const cents=book.payout(p)
 if(cents)await post(c,{sourceKey:'payout-tax:'+p.id,propertyId:p.propertyId!,bookingId:p.bookingId!,effectiveDate,sourceType:'payout-tax',sourceId:p.id,sourceRevision:p.revision,lines:pair('ownerLiability','taxes',cents)})
}
/** Tax evidence recorded for the same stay posts the liability as a receivable. The payout already paid it, so it counts once. */
export async function payoutTaxSources(c:Context){
 const rows=await contextJournals(c),byId=new Map(rows.map(j=>[j.id,j]))
 for(const bookingId of new Set(rows.filter(j=>j.sourceType==='payout-tax').map(j=>j.bookingId))){
  const own=rows.filter(j=>j.bookingId===bookingId),of=(...types:string[])=>own.filter(j=>types.includes((byId.get(j.reversalOf??'')??j).sourceType))
  const bridges=own.filter(j=>j.sourceKey.startsWith(`payout-tax-source:${bookingId}:`))
  const due=Math.max(0,Math.min(-net(of(...TAX_SOURCES),'receivable'),net(of('payout-tax'),'taxes')))-net(bridges,'receivable')
  if(!due)continue
  const last=own.filter(j=>j.sourceType==='payout-tax').at(-1)!
  await post(c,{sourceKey:`payout-tax-source:${bookingId}:${bridges.length}`,propertyId:last.propertyId,bookingId,ownerKey:last.ownerKey,legalEntity:last.legalEntity,effectiveDate:c.now.slice(0,10),sourceType:'direct-tax-allocation',sourceId:last.sourceId,sourceRevision:last.sourceRevision,lines:pair('taxes','receivable',due)})
 }
}
/** Lodging tax inside these payouts that the ledger already holds as tax payable. A split must not set it apart twice. */
export async function postedPayoutTax(c:Context,book:TaxBook,payouts:Payout[]){
 const rows=await contextJournals(c),reversed=new Set(rows.map(j=>j.reversalOf)),live=rows.filter(j=>!reversed.has(j.id)),keys=new Set(live.map(j=>j.sourceKey)),extras=await offers(c)
 const posted=(p:Payout)=>{
  if(keys.has('payout-tax:'+p.id))return true
  if(!p.paymentId)return false
  const extra=extras.find(o=>o.paymentId===p.paymentId)
  return keys.has('direct-payment:'+p.paymentId)||!!extra&&live.some(j=>j.sourceId===extra.id&&j.sourceType.startsWith('promotion-owner-'))
 }
 return payouts.filter(posted).reduce((n,p)=>n+(book.payout(p)??0),0)
}
