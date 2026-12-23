import { type Context,type Property,type Statement,type StatementLine,need,text,integer,newId,sha } from '../model'
import { allocationTerms,managerPaysFee } from '../properties/terms'
import { carriedLines,refundOwners,statementRefunds } from './guest-refunds'
import { bookingLine,listed,payoutLine,unmatchedLines,unpaidStays } from './blockers'
import { contextTaxBook } from './lodging-tax'
import { ownPayments } from './own-payments'
import { commission,correctableOwners,payoutTaxLine,refundTaxLines,taxCorrection,taxNote,unknownTaxNote } from './statement-tax'
import type { StatementDetails } from './statement-notes'
import type { Payout } from './types'

const sum=(rows:{amountCents:number}[])=>rows.reduce((n,r)=>n+r.amountCents,0)
const termsOf=(c:Context,bookingId:string)=>allocationTerms(c.data,c.data.bookings.find(b=>b.id===bookingId)!)

/** Payouts, refunds, lodging tax and carried balances of one owner, read the same way at preparation and approval. */
async function sources(c:Context,propertyId:string,email:string,payouts:Payout[],correct:boolean){
 const refunds=await statementRefunds(c,propertyId,email,payouts),carried=carriedLines(c,propertyId,email),book=await contextTaxBook(c)
 const byPayout=new Map(payouts.map(p=>[p.id,payoutTaxLine(book,p)])),returned=refundTaxLines(book,refunds.lines),earlier=taxCorrection(c,book,propertyId,email,[...[...byPayout.values()].flat(),...returned],correct)
 const tax={payouts:byPayout,rest:[...returned,...earlier.lines]}
 const taxLines=[...[...byPayout.values()].flat(),...tax.rest],taxCents=0-sum(taxLines)
 const taxNotes=[...taxNote(taxCents),...earlier.notes,...unknownTaxNote(book,payouts)]
 const extra={refunds:refunds.lines,carried,uncertain:refunds.uncertain,taxLines,taxNotes}
 const baseline=await sha(JSON.stringify(Object.values(extra).some(rows=>rows.length)?{payouts,...extra}:payouts))
 return {refunds,carried,tax,taxLines,taxCents,taxNotes,returnedCents:earlier.commissionCents,baseline}
}
const open=(c:Context,propertyId:string,month:string)=>c.data.payouts.filter(r=>r.propertyId===propertyId&&r.date.startsWith(month)&&!r.statementId)

export async function importedStatement(c:Context,p:Record<string,unknown>,prop:Property,month:string):Promise<Statement>{
 const all=open(c,prop.id,month),correct=p.correctTax==='yes'
 const unmatched=unmatchedLines(all)
 need(!unmatched.length,`Match every imported payout in this home and month before preparing a statement: ${listed(unmatched,payoutLine)}.`,409)
 const unpaid=unpaidStays(c.data.bookings,prop.id,month,b=>c.data.payouts.some(p=>p.bookingId===b.id&&p.match==='matched'))
 const nothing=`Import payouts for this home and month first.${unpaid.length?` No payout is on record for ${listed(unpaid,bookingLine)}.`:''}`
 const ownedBy=(email:string)=>all.filter(r=>termsOf(c,r.bookingId!).ownerEmail===email)
 const correctable=correct?correctableOwners(c,await contextTaxBook(c),prop.id):[]
 const owners=[...new Set([...all.map(r=>termsOf(c,r.bookingId!).ownerEmail),...await refundOwners(c,prop.id,ownedBy),...correctable])],selected=String(p.statementOwnerEmail??'').trim().toLowerCase()
 need(owners.length<=1||selected,`This month has stays for different owners (${owners.join(', ')}). Enter the statement owner email to prepare each separately.`,409)
 const ownerEmail=selected||owners[0]
 need(!correct||correctable.some(email=>email===ownerEmail),'No earlier statement for this home and owner still counts lodging tax as owner money. Clear that choice.',409)
 need(ownerEmail,nothing)
 const payouts=ownedBy(ownerEmail),{refunds,carried,tax,taxLines,taxCents,taxNotes,returnedCents,baseline}=await sources(c,prop.id,ownerEmail,payouts,correct)
 need(payouts.length>0||refunds.lines.length>0||correct,nothing)
 need(p.expenses===undefined||Array.isArray(p.expenses)&&p.expenses.length<=100,'Provide up to 100 paid owner expenses')
 const expenses:StatementLine[]=((p.expenses??[]) as any[]).map(e=>({description:text(e?.description,'expense description',300),amountCents:-integer(e?.amountCents,'expense cents',1,100_000_000),category:'expense'}))
 const damage=new Set((await ownPayments(c.db)).filter(o=>o.kind==='damage').map(o=>o.paymentId))
 const isDamage=(r:Payout)=>r.source==='stripe'&&!!r.paymentId&&damage.has(r.paymentId)
 const managerFee=(r:Payout)=>managerPaysFee(termsOf(c,r.bookingId!),r.source)
 const lines:StatementLine[]=payouts.flatMap(r=>[
  {description:`${r.source} ${r.reference} · ${isDamage(r)?(r.grossCents<0?'damage charge returned to the guest':'damage charge')+', no commission':'gross'}`,amountCents:r.grossCents,payoutId:r.id,bookingId:r.bookingId!,category:'gross' as const},
  ...tax.payouts.get(r.id)!,
  ...(r.feeCents&&!managerFee(r)?[{description:`${r.source} ${r.reference} · ${r.source==='stripe'?'card processing fee, paid by the owner':'imported channel fee'}`,amountCents:-r.feeCents,payoutId:r.id,bookingId:r.bookingId!,category:'channelFee' as const}]:[]),
 ])
 lines.push(...refunds.lines,...tax.rest,...expenses,...carried)
 const grossCents=payouts.reduce((n,r)=>n+r.grossCents,0),settlementCents=payouts.reduce((n,r)=>n+r.netCents,0)
 const managerFeeCents=payouts.filter(managerFee).reduce((n,r)=>n+r.feeCents,0),channelFeeCents=payouts.reduce((n,r)=>n+r.feeCents,0)-managerFeeCents
 const ownerCardFeeCents=payouts.filter(r=>r.source==='stripe'&&!managerFee(r)).reduce((n,r)=>n+r.feeCents,0)
 need(grossCents-channelFeeCents-managerFeeCents===settlementCents,'Imported payouts do not reconcile to gross less channel fees',409)
 // Commission follows the money the owner keeps: rent and its refunds without their lodging tax, never a damage charge.
 const commissionable=new Map<string,number>()
 const earned=lines.filter(l=>l.category==='gross'&&!isDamage(payouts.find(r=>r.id===l.payoutId)!)||l.category==='refund'&&!refunds.damage.has(l.refundId!)||l.category==='tax'&&!l.statementId)
 for(const line of earned){
  const terms=termsOf(c,line.bookingId!)
  if(line.category!=='tax'){line.managementAgreementId=terms.id;line.commissionBps=terms.commissionBps}
  commissionable.set(line.bookingId!,(commissionable.get(line.bookingId!)??0)+line.amountCents)
 }
 const managementFeeCents=[...commissionable].reduce((n,[id,kept])=>n+commission(kept,termsOf(c,id).commissionBps),0)-returnedCents
 const expenseCents=-sum(expenses),refundCents=sum(refunds.lines),carriedCents=sum(carried)
 const netCents=grossCents-taxCents-channelFeeCents-managementFeeCents-expenseCents+refundCents+carriedCents
 const details:StatementDetails={
  ...(ownerCardFeeCents?{ownerCardFeeCents}:{}),...(managerFeeCents?{managerFeeCents}:{}),
  ...(refunds.lines.length?{refundCents}:{}),...(carried.length?{carriedCents}:{}),...(taxNotes.length?{taxNotes}:{}),
  ...(netCents<0?{carriesForward:true as const}:{}),...(refunds.uncertain.length?{uncertain:refunds.uncertain}:{}),
 }
 const first=termsOf(c,(payouts[0]??refunds.lines[0]??taxLines[0]).bookingId!)
 // A correction alone goes to the owner of the statement it corrects, even when the stay has moved to another owner since.
 const owner=payouts.length||refunds.lines.length?first:c.data.statements.find(s=>s.id===taxLines[0].statementId)!
 // The saved tax total, zero included, marks a statement that sets lodging tax apart.
 return {id:newId(),revision:newId(),propertyId:prop.id,propertyRevision:prop.revision,propertyName:prop.name,ownerName:owner.ownerName,ownerEmail:owner.ownerEmail,month,lines,source:'imported',payoutIds:payouts.map(r=>r.id),sourceBaseline:baseline,...details,taxCents,channelFeeCents,settlementCents,expenseCents,commissionBps:first.commissionBps,grossCents,managementFeeCents,netCents,status:'draft',preparedBy:c.actor.id,preparedAt:c.now}
}
export async function approveImportedStatement(c:Context,row:Statement){
 const payouts=open(c,row.propertyId,row.month).filter(r=>r.bookingId&&termsOf(c,r.bookingId).ownerEmail===row.ownerEmail)
 // The draft was prepared with or without the correction of earlier statements. Its sources must still read the same way.
 const current=[await sources(c,row.propertyId,row.ownerEmail,payouts,false),await sources(c,row.propertyId,row.ownerEmail,payouts,true)]
 need(current.some(s=>s.baseline===row.sourceBaseline),'Payouts, refunds or the lodging tax inside them changed. Prepare and review a new statement.',409)
 const unmatched=unmatchedLines(payouts);need(!unmatched.length,`Match every imported payout before approval: ${listed(unmatched,payoutLine)}.`,409)
 for(const payout of payouts)payout.statementId=row.id
}
