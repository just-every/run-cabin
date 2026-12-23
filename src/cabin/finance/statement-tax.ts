import { need,type Context,type Data,type Statement,type StatementLine } from '../model'
import type { FinancialAllocation } from './allocation-types'
import type { Payout } from './types'
import { percent } from './allocation-calculation'
import { storedTaxBook,type TaxBook } from './lodging-tax'
import { statementMonth } from './presentation'
import { correctTaxLabel,dollars } from './statement-notes'

const sum=(rows:{amountCents:number}[])=>rows.reduce((n,r)=>n+r.amountCents,0)
/** A returned rent takes back exactly the commission it earned. */
export const commission=(gross:number,bps:number)=>gross<0?-percent(-gross,bps):percent(gross,bps)
const providers:Record<string,string>={airbnb:'Airbnb',vrbo:'Vrbo','booking.com':'Booking.com',stripe:'Stripe'}
const named=(p:Payout)=>`${providers[p.source]??p.source} ${p.reference} (${dollars(p.grossCents)})`

/** The part of a refund line that is lodging tax. A line that moves only part of a refund carries that part of its tax. */
function refundTax(book:TaxBook,line:StatementLine){
 const r=book.refund(line.refundId!)
 return r?Math.sign(line.amountCents)*Math.round(r.taxCents*Math.abs(line.amountCents)/r.totalCents):0
}
/** One line takes the tax out of the money beside it, so it is neither the owner's income nor a base for commission. */
export const payoutTaxLine=(book:TaxBook,p:Payout):StatementLine[]=>{
 const cents=book.payout(p);return cents?[{description:`${p.source} ${p.reference} · lodging tax ${cents>0?'collected from the guest, owed to the tax office':'returned to the guest'}`,amountCents:-cents,payoutId:p.id,bookingId:p.bookingId!,category:'tax'}]:[]
}
export const refundTaxLines=(book:TaxBook,refunds:StatementLine[]):StatementLine[]=>refunds.flatMap(l=>{
 const cents=refundTax(book,l);return cents?[{description:`Lodging tax inside that refund · ${l.description}`,amountCents:-cents,refundId:l.refundId,bookingId:l.bookingId,category:'tax' as const}]:[]
})
/** Names every payout whose tax Cabin cannot know. It counts in full, as the provider reported it. */
export function unknownTaxNote(book:TaxBook,payouts:Payout[]):string[]{
 const rows=payouts.filter(p=>p.grossCents&&book.payout(p)===undefined)
 return rows.length?[`Lodging tax not known: Cabin holds no quote, price or refund that shows whether ${rows.map(named).join(', ')} ${rows.length===1?'contains':'contain'} lodging tax. ${rows.length===1?'It counts':'They count'} in full, as the provider reported. Check the provider’s own report for tax you still have to pay over.`]:[]
}
export const taxNote=(cents:number)=>cents>0
 ?[`Lodging tax of ${dollars(cents)} was collected from guests and is owed to the tax office. It is not the owner’s income and no commission is taken on it.`]
 :cents<0?[`Lodging tax of ${dollars(-cents)} went back to guests and comes out of the tax set aside, not out of the owner’s money.`]:[]

/** Tax an approved statement counted as the owner's money. The statement itself never changes. */
export interface CountedTax {
 taxCents:number; commissionCents:number; ownerCents:number
 status:'open'|'corrected'|'ledger'|'split'
 /** What happened, for everyone who reads the statement. */
 text:string
 /** What the manager can do about it, while something is left to do. */
 correction?:string
 stays:{bookingId:string;taxCents:number;commissionCents:number}[]
}
/** Statements approved before Cabin set tax apart carry no tax total. Read again what Cabin knows about their payments. */
export function countedTax(data:Pick<Data,'payouts'|'statements'|'financialAllocations'>,book:TaxBook):Map<string,CountedTax>{
 const approved=data.statements.filter(s=>s.status==='approved'),result=new Map<string,CountedTax>()
 const found=approved.filter(s=>s.source==='imported'&&s.taxCents===undefined).flatMap(s=>[
  ...data.payouts.filter(p=>s.payoutIds?.includes(p.id)).map(p=>({s,payment:p.paymentId??p.id,bookingId:p.bookingId!,cents:book.payout(p)??0})),
  ...s.lines.filter(l=>l.category==='refund').map(l=>({s,payment:book.refund(l.refundId!)?.paymentId??l.refundId!,bookingId:l.bookingId!,cents:refundTax(book,l)})),
 ]).filter(r=>r.cents)
 // A payment credited in one old statement and returned in another has nothing left to correct.
 const left=new Map<string,number>();for(const r of found)left.set(r.payment,(left.get(r.payment)??0)+r.cents)
 for(const s of new Set(found.map(r=>r.s))){
  const tax=new Map<string,number>();for(const r of found)if(r.s===s&&left.get(r.payment))tax.set(r.bookingId,(tax.get(r.bookingId)??0)+r.cents)
  const stays=[...tax].filter(([,cents])=>cents).map(([bookingId,taxCents])=>{
   const lines=s.lines.filter(l=>l.bookingId===bookingId&&l.commissionBps!==undefined),bps=lines[0]?.commissionBps??0,base=sum(lines)
   return {bookingId,taxCents,commissionCents:commission(base,bps)-commission(base-taxCents,bps)}
  })
  if(!stays.length)continue
  const taxCents=stays.reduce((n,r)=>n+r.taxCents,0),commissionCents=stays.reduce((n,r)=>n+r.commissionCents,0),ownerCents=taxCents-commissionCents
  const fix=approved.find(t=>t.lines.some(l=>l.category==='tax'&&l.statementId===s.id))
  const close=approved.find(t=>t.source==='ledger'&&t.propertyId===s.propertyId&&t.ownerEmail===s.ownerEmail&&t.month>=s.month&&t.close!.cutoff>=s.approval!.at)
  const counted=taxCents>0?`This statement counted ${dollars(taxCents)} of lodging tax as the owner’s money and took ${dollars(commissionCents)} commission on it.`:`This statement took ${dollars(-taxCents)} of returned lodging tax out of the owner’s money and gave back ${dollars(-commissionCents)} commission on it.`
  const status=fix?'corrected':close?'ledger':'open'
  const text=`${counted} It stays as it was sent. `+(fix?`Corrected in the ${statementMonth(fix.month)} statement ${fix.id}.`
   :close?`The ${statementMonth(close.month)} ledger close took over this owner’s balance afterwards. Compare its tax total before correcting anything by hand.`
   :`It is not corrected yet.`)
  const correction=`To correct it, choose “${correctTaxLabel}” when you prepare a later statement for this home and owner. That ${ownerCents>=0?`takes ${dollars(ownerCents)} back from`:`returns ${dollars(-ownerCents)} to`} the owner, settles the commission and sets the tax apart for the tax office.`
  result.set(s.id,{taxCents,commissionCents,ownerCents,status,text,...(status==='open'?{correction}:{}),stays})
 }
 // A statement with tax notes already says this itself.
 for(const s of approved.filter(s=>s.source==='allocated'&&!s.taxNotes)){
  const stays=splitDifferences(book,data.payouts,data.financialAllocations.filter(a=>s.allocationIds?.includes(a.id))).map(r=>({...r,commissionCents:0}))
  if(!stays.length)continue
  const taxCents=stays.reduce((n,r)=>n+r.taxCents,0)
  result.set(s.id,{taxCents,commissionCents:0,ownerCents:taxCents,status:'split',stays,text:splitText(s.taxCents??0,taxCents),correction:splitCorrection(taxCents)})
 }
 return result
}
const splitText=(split:number,missing:number)=>`The approved split behind this statement sets aside ${dollars(split)} of lodging tax. The guests’ quotes and payments show ${dollars(split+missing)}. The approved split stays as it is.`
const splitCorrection=(missing:number)=>`Settle the difference of ${dollars(Math.abs(missing))} with the owners and your accountant.`
/** The lodging tax inside a stay's settled receipts, or undefined when any of them is not known. */
export function receiptsTax(book:TaxBook,payouts:Payout[]):number|undefined{
 const rows=payouts.map(p=>book.payout(p));return rows.some(n=>n===undefined)?undefined:rows.reduce<number>((n,v)=>n+v!,0)
}
/** Approved splits whose typed tax differs from the tax Cabin knows. */
const splitDifferences=(book:TaxBook,payouts:Payout[],allocations:FinancialAllocation[])=>allocations.filter(a=>a.kind==='revenue').flatMap(a=>{
 const known=receiptsTax(book,payouts.filter(p=>a.sourceIds.includes(p.id)))
 return known!==undefined&&known!==a.taxCents?[{bookingId:a.bookingId,taxCents:known-a.taxCents}]:[]
})
/** A structured split takes the tax its manager entered. Say where Cabin knows better, and where it cannot check. */
export function splitTaxNotes(book:TaxBook,payouts:Payout[],allocations:FinancialAllocation[]):string[]{
 const revenue=allocations.filter(a=>a.kind==='revenue'),split=revenue.reduce((n,a)=>n+a.taxCents,0),missing=splitDifferences(book,payouts,revenue).reduce((n,r)=>n+r.taxCents,0)
 const unchecked=payouts.filter(p=>p.grossCents&&book.payout(p)===undefined)
 return [...taxNote(split),...(missing?[`${splitText(split,missing)} ${splitCorrection(missing)}`]:[]),
  ...(unchecked.length?[`Lodging tax not known to Cabin for ${unchecked.map(named).join(', ')}. The tax here was entered from the receipt breakdown.`]:[])]
}
/** The tax entered for a split must be the tax Cabin knows, or at least the part it knows. */
export function checkSplitTax(book:TaxBook,payouts:Payout[],taxCents:number){
 const known=receiptsTax(book,payouts),part=payouts.some(p=>p.grossCents<0)?0:payouts.reduce((n,p)=>n+(book.payout(p)??0),0)
 need(known===undefined||taxCents===known,`These receipts contain ${dollars(known??0)} of lodging tax by the guest’s own quote, price and refunds. Enter ${known} cents as collected tax and the rest as rent or pass-through.`,409)
 need(taxCents>=part,`These receipts contain at least ${dollars(part)} of lodging tax by the guest’s own quote and price. Enter ${part} cents or more as collected tax.`,409)
}
/** Chosen by whoever prepares the statement. Each earlier statement is corrected exactly once. */
export function taxCorrection(c:Context,book:TaxBook,propertyId:string,ownerEmail?:string){
 const rows=[...countedTax(c.data,book)].flatMap(([id,counted])=>{
  const s=c.data.statements.find(s=>s.id===id)!
  return counted.status==='open'&&s.propertyId===propertyId&&(!ownerEmail||s.ownerEmail===ownerEmail)?[{s,counted}]:[]
 })
 const lines:StatementLine[]=rows.flatMap(({s,counted})=>counted.stays.map(r=>({description:`Correction of the ${statementMonth(s.month)} statement ${s.id} · lodging tax it counted as owner money, now set apart for the tax office`,amountCents:-r.taxCents,category:'tax' as const,statementId:s.id,bookingId:r.bookingId})))
 return {lines,owners:[...new Set(rows.map(r=>r.s.ownerEmail))],commissionCents:rows.reduce((n,r)=>n+r.counted.commissionCents,0),
  corrected:rows.map(({s,counted})=>`Corrects the ${statementMonth(s.month)} statement ${s.id}: ${dollars(counted.commissionCents)} commission taken on its lodging tax is returned in the management fee.`),
  open:rows.map(({s,counted})=>`Not corrected here: the ${statementMonth(s.month)} statement ${s.id} counted ${dollars(counted.taxCents)} of lodging tax as the owner’s money.`)}
}
/** Lodging tax inside a statement's gross receipts, as far as Cabin knows it. */
export const taxInGross=(s:Statement)=>s.source!=='imported'?s.taxCents??0:s.taxCents===undefined?Math.max(0,s.countedTax?.taxCents??0):0-sum(s.lines.filter(l=>l.category==='tax'&&l.payoutId))
/** Every reader of an old statement sees this beside it. It is worked out when read and never stored. */
export async function withCountedTax(db:D1Database,data:Pick<Data,'payouts'|'bookings'|'statements'|'financialAllocations'>){
 if(!data.statements.some(s=>s.status==='approved'&&(s.source==='allocated'||s.source==='imported'&&s.taxCents===undefined)))return
 const counted=countedTax(data,await storedTaxBook(db,data))
 for(const s of data.statements){const row=counted.get(s.id);if(row)s.countedTax=row}
}
