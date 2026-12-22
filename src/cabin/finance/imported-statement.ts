import { type Context,type Property,type Statement,type StatementLine,need,text,integer,newId,sha } from '../model'
import { allocationTerms,managerPaysFee } from '../properties/terms'
import { percent } from './allocation-calculation'
import { carriedLines,refundOwners,statementRefunds } from './guest-refunds'
import { bookingLine,listed,payoutLine,unmatchedLines,unpaidStays } from './blockers'
import { ownPayments } from './own-payments'
import type { StatementDetails } from './statement-notes'
import type { Payout } from './types'

const sum=(rows:{amountCents:number}[])=>rows.reduce((n,r)=>n+r.amountCents,0)
const termsOf=(c:Context,bookingId:string)=>allocationTerms(c.data,c.data.bookings.find(b=>b.id===bookingId)!)
/** A returned rent takes back exactly the commission it earned. */
const commission=(gross:number,bps:number)=>gross<0?-percent(-gross,bps):percent(gross,bps)

/** Payouts, refunds and carried balances of one owner, read the same way at preparation and approval. */
async function sources(c:Context,propertyId:string,email:string,payouts:Payout[]){
 const refunds=await statementRefunds(c,propertyId,email,payouts),carried=carriedLines(c,propertyId,email)
 const extra={refunds:refunds.lines,carried,uncertain:refunds.uncertain}
 const baseline=await sha(JSON.stringify(Object.values(extra).some(rows=>rows.length)?{payouts,...extra}:payouts))
 return {refunds,carried,baseline}
}
const open=(c:Context,propertyId:string,month:string)=>c.data.payouts.filter(r=>r.propertyId===propertyId&&r.date.startsWith(month)&&!r.statementId)

export async function importedStatement(c:Context,p:Record<string,unknown>,prop:Property,month:string):Promise<Statement>{
 const all=open(c,prop.id,month)
 const unmatched=unmatchedLines(all)
 need(!unmatched.length,`Match every imported payout in this home and month before preparing a statement: ${listed(unmatched,payoutLine)}.`,409)
 const unpaid=unpaidStays(c.data.bookings,prop.id,month,b=>c.data.payouts.some(p=>p.bookingId===b.id&&p.match==='matched'))
 const nothing=`Import payouts for this home and month first.${unpaid.length?` No payout is on record for ${listed(unpaid,bookingLine)}.`:''}`
 const ownedBy=(email:string)=>all.filter(r=>termsOf(c,r.bookingId!).ownerEmail===email)
 const owners=[...new Set([...all.map(r=>termsOf(c,r.bookingId!).ownerEmail),...await refundOwners(c,prop.id,ownedBy)])],selected=String(p.statementOwnerEmail??'').trim().toLowerCase()
 need(owners.length<=1||selected,`This month has stays for different owners (${owners.join(', ')}). Enter the statement owner email to prepare each separately.`,409)
 const ownerEmail=selected||owners[0]
 need(ownerEmail,nothing)
 const payouts=ownedBy(ownerEmail),{refunds,carried,baseline}=await sources(c,prop.id,ownerEmail,payouts)
 need(payouts.length>0||refunds.lines.length>0,nothing)
 need(p.expenses===undefined||Array.isArray(p.expenses)&&p.expenses.length<=100,'Provide up to 100 paid owner expenses')
 const expenses:StatementLine[]=((p.expenses??[]) as any[]).map(e=>({description:text(e?.description,'expense description',300),amountCents:-integer(e?.amountCents,'expense cents',1,100_000_000),category:'expense'}))
 const damage=new Set((await ownPayments(c.db)).filter(o=>o.kind==='damage').map(o=>o.paymentId))
 const isDamage=(r:Payout)=>r.source==='stripe'&&!!r.paymentId&&damage.has(r.paymentId)
 const managerFee=(r:Payout)=>managerPaysFee(termsOf(c,r.bookingId!),r.source)
 const lines:StatementLine[]=payouts.flatMap(r=>[
  {description:`${r.source} ${r.reference} · ${isDamage(r)?(r.grossCents<0?'damage charge returned to the guest':'damage charge')+', no commission':'gross'}`,amountCents:r.grossCents,payoutId:r.id,bookingId:r.bookingId!,category:'gross' as const},
  ...(r.feeCents&&!managerFee(r)?[{description:`${r.source} ${r.reference} · ${r.source==='stripe'?'card processing fee, paid by the owner':'imported channel fee'}`,amountCents:-r.feeCents,payoutId:r.id,bookingId:r.bookingId!,category:'channelFee' as const}]:[]),
 ])
 lines.push(...refunds.lines,...expenses,...carried)
 const grossCents=payouts.reduce((n,r)=>n+r.grossCents,0),settlementCents=payouts.reduce((n,r)=>n+r.netCents,0)
 const managerFeeCents=payouts.filter(managerFee).reduce((n,r)=>n+r.feeCents,0),channelFeeCents=payouts.reduce((n,r)=>n+r.feeCents,0)-managerFeeCents
 const ownerCardFeeCents=payouts.filter(r=>r.source==='stripe'&&!managerFee(r)).reduce((n,r)=>n+r.feeCents,0)
 need(grossCents-channelFeeCents-managerFeeCents===settlementCents,'Imported payouts do not reconcile to gross less channel fees',409)
 // Commission follows the money the owner keeps: rent and its refunds, never a damage charge.
 const commissionable=new Map<string,number>()
 const earned=lines.filter(l=>l.category==='gross'&&!isDamage(payouts.find(r=>r.id===l.payoutId)!)||l.category==='refund'&&!refunds.damage.has(l.refundId!))
 for(const line of earned){
  const terms=termsOf(c,line.bookingId!);line.managementAgreementId=terms.id;line.commissionBps=terms.commissionBps
  commissionable.set(line.bookingId!,(commissionable.get(line.bookingId!)??0)+line.amountCents)
 }
 const managementFeeCents=[...commissionable].reduce((n,[id,gross])=>n+commission(gross,termsOf(c,id).commissionBps),0)
 const expenseCents=-sum(expenses),refundCents=sum(refunds.lines),carriedCents=sum(carried)
 const netCents=grossCents-channelFeeCents-managementFeeCents-expenseCents+refundCents+carriedCents
 const details:StatementDetails={
  ...(ownerCardFeeCents?{ownerCardFeeCents}:{}),...(managerFeeCents?{managerFeeCents}:{}),
  ...(refunds.lines.length?{refundCents}:{}),...(carried.length?{carriedCents}:{}),
  ...(netCents<0?{carriesForward:true as const}:{}),...(refunds.uncertain.length?{uncertain:refunds.uncertain}:{}),
 }
 const first=termsOf(c,(payouts[0]??refunds.lines[0]).bookingId!)
 return {id:newId(),revision:newId(),propertyId:prop.id,propertyRevision:prop.revision,propertyName:prop.name,ownerName:first.ownerName,ownerEmail:first.ownerEmail,month,lines,source:'imported',payoutIds:payouts.map(r=>r.id),sourceBaseline:baseline,...details,channelFeeCents,settlementCents,expenseCents,commissionBps:first.commissionBps,grossCents,managementFeeCents,netCents,status:'draft',preparedBy:c.actor.id,preparedAt:c.now}
}
export async function approveImportedStatement(c:Context,row:Statement){
 const payouts=open(c,row.propertyId,row.month).filter(r=>r.bookingId&&termsOf(c,r.bookingId).ownerEmail===row.ownerEmail)
 need((await sources(c,row.propertyId,row.ownerEmail,payouts)).baseline===row.sourceBaseline,'Payouts or refunds changed. Prepare and review a new statement.',409)
 const unmatched=unmatchedLines(payouts);need(!unmatched.length,`Match every imported payout before approval: ${listed(unmatched,payoutLine)}.`,409)
 for(const payout of payouts)payout.statementId=row.id
}
