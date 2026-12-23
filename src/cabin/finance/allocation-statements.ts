import { type Context, type Statement, type StatementLine, type Property, need, newId, sha } from '../model'
import { allocationTerms, managerPaysFee } from '../properties/terms'
import { carriedLines, statementRefunds } from './guest-refunds'
import { contextTaxBook } from './lodging-tax'
import { dollars, type StatementDetails } from './statement-notes'
import { splitTaxNotes } from './statement-tax'
import { listed,payoutLine } from './blockers'
import type { Payout } from './types'
import type { FinancialAllocation } from './allocation-types'
/** An approved split has no line for a refund or a carried balance, so the statement names it instead of quietly leaving it out. */
async function sources(c:Context,propertyId:string,email:string,payouts:Payout[],allocations:FinancialAllocation[]){
 const refunds=await statementRefunds(c,propertyId,email,payouts)
 const uncertain:NonNullable<StatementDetails['uncertain']>=[...refunds.uncertain,...refunds.lines.filter(l=>l.amountCents<0).map(l=>({description:`Not in these totals: ${l.description} · ${dollars(-l.amountCents)}`,amountCents:-l.amountCents,bookingId:l.bookingId!})),
  ...carriedLines(c,propertyId,email).map(l=>({description:`Not in these totals: ${l.description}, ${dollars(-l.amountCents)} below zero. Settle it in the ledger close.`,amountCents:-l.amountCents}))]
 const taxNotes=splitTaxNotes(await contextTaxBook(c),payouts,allocations)
 return {uncertain,taxNotes,baseline:await sha(JSON.stringify({payouts,allocations,...(uncertain.length?{uncertain}:{}),...(taxNotes.length?{taxNotes}:{})}))}
}
/** Statements consume frozen allocations; saving richer terms must never quietly use the legacy gross-only formula. */
export async function allocatedStatement(c:Context,p:Record<string,unknown>,prop:Property,month:string):Promise<Statement|undefined>{
 const payouts=c.data.payouts.filter(r=>r.propertyId===prop.id&&r.date.startsWith(month)&&!r.statementId)
 if(!payouts.some(r=>r.bookingId&&allocationTerms(c.data,c.data.bookings.find(b=>b.id===r.bookingId)!).allocation))return undefined
 need(p.expenses===undefined||Array.isArray(p.expenses)&&!p.expenses.length,'Add evidenced costs through Shared invoice approval; do not enter the same cost twice.',409)
 const allocations=c.data.financialAllocations.filter(a=>a.propertyId===prop.id&&a.status==='approved'&&(a.kind==='cost'?a.period===month:a.kind==='revenue'&&a.sourceIds.some(id=>payouts.some(p=>p.id===id))))
 const revenue=allocations.filter(a=>a.kind==='revenue'),ids=revenue.flatMap(a=>a.sourceIds)
 const open=payouts.filter(p=>p.match!=='matched'||ids.filter(id=>id===p.id).length!==1)
 need(!open.length&&ids.every(id=>payouts.some(p=>p.id===id)),`Approve exact revenue allocations for every matched payout in this month before preparing its statement${open.length?`: ${listed(open,payoutLine)}`:''}.`,409)
 const lines:StatementLine[]=allocations.flatMap(a=>a.parts.flatMap(part=>[
  ...(part.grossCents?[{description:`${part.ownerName} · receipts · allocation ${a.id}`,amountCents:part.grossCents,category:'gross' as const,bookingId:a.bookingId||undefined,managementAgreementId:a.agreementId,commissionBps:a.terms.commissionBps}]:[]),
  ...(part.channelFeeCents?[{description:`${part.ownerName} · channel fees`,amountCents:-part.channelFeeCents,category:'channelFee' as const}]:[]),
  ...(part.expenseCents?[{description:`${part.ownerName} · ${a.description} · invoice ${a.sourceIds.join(', ')}`,amountCents:-part.expenseCents,category:'expense' as const}]:[])
 ]))
 const sum=(key:'grossCents'|'channelFeeCents'|'managementFeeCents'|'taxCents'|'reserveCents'|'expenseCents'|'payableCents')=>allocations.reduce((n,a)=>n+a.parts.reduce((n,part)=>n+part[key],0),0)
 const owners=new Map<string,{name:string;email:string;payableCents:number;reserveCents:number}>()
 for(const a of allocations)for(const part of a.parts){const prior=owners.get(part.ownerEmail)??{name:part.ownerName,email:part.ownerEmail,payableCents:0,reserveCents:0};prior.payableCents+=part.payableCents;prior.reserveCents+=part.reserveCents;owners.set(part.ownerEmail,prior)}
 const terms=revenue[0].terms,{uncertain,taxNotes,baseline}=await sources(c,prop.id,terms.ownerEmail,payouts,allocations)
 const cardFees=(manager:boolean)=>revenue.flatMap(a=>payouts.filter(p=>a.sourceIds.includes(p.id)&&p.source==='stripe'&&managerPaysFee(a.terms,p.source)===manager)).reduce((n,p)=>n+p.feeCents,0)
 const ownerCardFeeCents=cardFees(false),managerFeeCents=cardFees(true)
 return {...(ownerCardFeeCents?{ownerCardFeeCents}:{}),...(managerFeeCents?{managerFeeCents}:{}),...(taxNotes.length?{taxNotes}:{}),...(uncertain.length?{uncertain}:{}),id:newId(),revision:newId(),propertyId:prop.id,propertyRevision:prop.revision,propertyName:prop.name,ownerName:terms.ownerName,ownerEmail:terms.ownerEmail,month,source:'allocated',lines,payoutIds:payouts.map(p=>p.id),allocationIds:allocations.map(a=>a.id),sourceBaseline:baseline,channelFeeCents:sum('channelFeeCents'),settlementCents:sum('grossCents')-sum('channelFeeCents'),expenseCents:sum('expenseCents'),commissionBps:terms.commissionBps,grossCents:sum('grossCents'),managementFeeCents:sum('managementFeeCents'),taxCents:sum('taxCents'),reserveCents:sum('reserveCents'),ownerAllocations:[...owners.values()],netCents:sum('payableCents'),status:'draft',preparedBy:c.actor.id,preparedAt:c.now}
}
export async function approveAllocatedStatement(c:Context,row:Statement){
 const payouts=c.data.payouts.filter(p=>p.propertyId===row.propertyId&&p.date.startsWith(row.month)&&!p.statementId)
 const allocations=c.data.financialAllocations.filter(a=>row.allocationIds?.includes(a.id))
 need(allocations.every(a=>a.status==='approved')&&(await sources(c,row.propertyId,row.ownerEmail,payouts,allocations)).baseline===row.sourceBaseline,'Payouts, allocations or the lodging tax inside them changed; prepare a fresh statement.',409)
 for(const payout of payouts)payout.statementId=row.id
}
