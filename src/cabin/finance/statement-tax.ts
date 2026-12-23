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
 /** What no later statement has corrected yet, stay by stay. */
 stays:{bookingId:string;taxCents:number;commissionCents:number}[]
}
/** Commission taken on part of a stay's kept money. Earlier corrections already returned the part before it. */
function commissionOn(s:Statement,bookingId:string,from:number,to:number){
 const lines=s.lines.filter(l=>l.bookingId===bookingId&&l.commissionBps!==undefined),bps=lines[0]?.commissionBps??0,base=sum(lines)
 return commission(base-from,bps)-commission(base-to,bps)
}
const correctionsOf=(approved:Statement[],s:Statement)=>approved.flatMap(t=>t.lines.filter(l=>l.category==='tax'&&l.statementId===s.id).map(l=>({t,bookingId:l.bookingId!,cents:-l.amountCents})))
const total=(rows:{cents:number}[])=>rows.reduce((n,r)=>n+r.cents,0)
/** Statements approved before Cabin set tax apart carry no tax total. Read again what Cabin knows about their payments. */
export function countedTax(data:Pick<Data,'payouts'|'statements'|'financialAllocations'>,book:TaxBook):Map<string,CountedTax>{
 const approved=data.statements.filter(s=>s.status==='approved'),result=new Map<string,CountedTax>()
 const found=approved.filter(s=>s.source==='imported'&&s.taxCents===undefined).flatMap(s=>[
  ...data.payouts.filter(p=>s.payoutIds?.includes(p.id)).map(p=>({s,payment:book.payment(p),bookingId:p.bookingId!,cents:book.payout(p)??0})),
  ...s.lines.filter(l=>l.category==='refund').map(l=>({s,payment:book.refund(l.refundId!)?.paymentId??l.refundId!,bookingId:l.bookingId!,cents:refundTax(book,l)})),
 ]).filter(r=>r.cents)
 // A payment credited in one old statement and returned in another has nothing left to correct.
 const left=new Map<string,number>();for(const r of found)left.set(r.payment,(left.get(r.payment)??0)+r.cents)
 for(const s of approved.filter(s=>s.source==='imported'&&s.taxCents===undefined)){
  const fixes=correctionsOf(approved,s),own=found.filter(r=>r.s===s)
  const rows=[...new Set([...own,...fixes].map(r=>r.bookingId))].map(bookingId=>{
   const live=total(own.filter(r=>r.bookingId===bookingId&&left.get(r.payment))),corrected=total(fixes.filter(r=>r.bookingId===bookingId))
   // Where the stay's price is no longer known, what was corrected before stands.
   const receipts=data.payouts.filter(p=>p.bookingId===bookingId&&s.payoutIds?.includes(p.id)),known=receipts.length>0&&receipts.every(p=>book.payout(p)!==undefined)
   return {bookingId,corrected,taxCents:known||Math.abs(live)>Math.abs(corrected)?live:corrected}
  }).filter(r=>r.taxCents||r.corrected)
  if(!rows.length)continue
  const taxCents=rows.reduce((n,r)=>n+r.taxCents,0),commissionCents=rows.reduce((n,r)=>n+commissionOn(s,r.bookingId,0,r.taxCents),0),ownerCents=taxCents-commissionCents
  const stays=rows.filter(r=>r.taxCents!==r.corrected).map(r=>({bookingId:r.bookingId,taxCents:r.taxCents-r.corrected,commissionCents:commissionOn(s,r.bookingId,r.corrected,r.taxCents)}))
  const close=approved.find(t=>t.source==='ledger'&&t.propertyId===s.propertyId&&t.ownerEmail===s.ownerEmail&&t.month>=s.month&&t.close!.cutoff>=s.approval!.at)
  const counted=taxCents>0?`This statement counted ${dollars(taxCents)} of lodging tax as the owner’s money and took ${dollars(commissionCents)} commission on it.`
   :taxCents<0?`This statement took ${dollars(-taxCents)} of returned lodging tax out of the owner’s money and gave back ${dollars(-commissionCents)} commission on it.`
   :'The payments in this statement now contain no lodging tax.'
  const status=!stays.length?'corrected':close?'ledger':'open',openCents=stays.reduce((n,r)=>n+r.taxCents-r.commissionCents,0)
  const done=[...new Set(fixes.map(r=>r.t))].map(t=>`${dollars(Math.abs(total(fixes.filter(r=>r.t===t))))} of it was corrected in the ${statementMonth(t.month)} statement ${t.id}.`)
  const text=[counted,'It stays as it was sent.',...done,...(status==='ledger'?[`The ${statementMonth(close!.month)} ledger close took over this owner’s balance afterwards. Compare its tax total before correcting anything by hand.`]
   :status==='open'?[done.length?'The rest is not corrected yet.':'It is not corrected yet.']:[])].join(' ')
  const correction=`To correct it, choose “${correctTaxLabel}” when you prepare a later statement for this home and owner. That ${openCents>=0?`takes ${dollars(openCents)} back from`:`returns ${dollars(-openCents)} to`} the owner, settles the commission and sets the tax apart for the tax office.`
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
function uncorrected(c:Context,book:TaxBook,propertyId:string){
 return [...countedTax(c.data,book)].flatMap(([id,counted])=>{
  const s=c.data.statements.find(s=>s.id===id)!
  return counted.status==='open'&&s.propertyId===propertyId?[{s,stays:counted.stays}]:[]
 })
}
export const correctableOwners=(c:Context,book:TaxBook,propertyId:string)=>[...new Set(uncorrected(c,book,propertyId).map(r=>r.s.ownerEmail))]
/** Corrects what earlier statements counted: all of it when the manager chooses so. Otherwise only the tax this statement
 * returns to a guest whose payment an earlier statement counted in full, because that tax was never set apart. */
export function taxCorrection(c:Context,book:TaxBook,propertyId:string,ownerEmail:string,taxLines:StatementLine[],all:boolean){
 const lines:StatementLine[]=[],notes:string[]=[];let commissionCents=0
 const paymentOf=(l:StatementLine)=>l.refundId?book.refund(l.refundId)?.paymentId:book.payment(c.data.payouts.find(p=>p.id===l.payoutId)!)
 for(const {s,stays} of uncorrected(c,book,propertyId).filter(r=>r.s.ownerEmail===ownerEmail)){
  const fixed=correctionsOf(c.data.statements.filter(s=>s.status==='approved'),s),month=statementMonth(s.month);let taken=0,returned=0,rest=0
  for(const r of stays){
   const payments=new Set(c.data.payouts.filter(p=>p.bookingId===r.bookingId&&s.payoutIds?.includes(p.id)).map(p=>book.payment(p)))
   const back=[...payments].reduce((n,id)=>n+Math.max(0,sum(taxLines.filter(l=>paymentOf(l)===id))),0),cents=all?r.taxCents:Math.max(0,Math.min(r.taxCents,back)),before=total(fixed.filter(f=>f.bookingId===r.bookingId))
   rest+=r.taxCents-cents;if(!cents)continue
   taken+=cents;returned+=commissionOn(s,r.bookingId,before,before+cents)
   lines.push({description:`Correction of the ${month} statement ${s.id} · lodging tax it counted as owner money, now ${all?'set apart for the tax office':'returned to the guest'}`,amountCents:-cents,category:'tax',statementId:s.id,bookingId:r.bookingId})
  }
  commissionCents+=returned
  if(all)notes.push(`Corrects the ${month} statement ${s.id}: ${dollars(returned)} commission taken on its lodging tax is returned in the management fee.`)
  else{
   if(taken)notes.push(`The ${month} statement ${s.id} counted ${dollars(taken)} of the lodging tax that went back to the guest here as the owner’s money. It comes back out of the owner’s money, with the ${dollars(returned)} commission taken on it.`)
   if(rest)notes.push(`Not corrected here: the ${month} statement ${s.id} counted ${dollars(rest)} ${taken?'more ':''}of lodging tax as the owner’s money.`)
  }
 }
 return {lines,notes,commissionCents}
}
/** Lodging tax inside a statement's gross receipts, as far as Cabin knows it. */
export const taxInGross=(s:Statement)=>s.source!=='imported'?s.taxCents??0:s.taxCents===undefined?Math.max(0,s.countedTax?.taxCents??0):0-sum(s.lines.filter(l=>l.category==='tax'&&l.payoutId))
/** Every reader of an old statement sees this beside it. It is worked out when read and never stored. */
export async function withCountedTax(db:D1Database,data:Pick<Data,'payouts'|'bookings'|'statements'|'financialAllocations'>){
 if(!data.statements.some(s=>s.status==='approved'&&(s.source==='allocated'||s.source==='imported'&&s.taxCents===undefined)))return
 const counted=countedTax(data,await storedTaxBook(db,data))
 for(const s of data.statements){const row=counted.get(s.id);if(row)s.countedTax=row}
}
