import { type Context,need,sha } from '../../model'
import { debit,credit,type Account } from '../../ledger/types'
import { revenueParts } from '../allocation-calculation'
import { revenuePostings } from '../allocation-commands'
import { nextMonth } from '../month-close'
import type { caseEvidence } from './evidence'
import { isAllocatedRefund } from './refund-source'
import type { FinancialCase,RefundPlan,Posting } from './types'

type Evidence=Awaited<ReturnType<typeof caseEvidence>>
const leg=(account:Account,amount:number)=>amount===0?[]:[(amount>0?credit:debit)(account,Math.abs(amount))]

export async function refundPlan(c:Context,row:FinancialCase,e:Evidence,payout:Evidence['payouts'][number]){
 const revenues=e.allocations.filter(a=>a.kind==='revenue'&&a.status==='approved')
 const root=revenues.find(a=>!a.correctionOf),allocation=revenues.at(-1)
 need(root&&allocation&&revenues.length<=2&&(allocation===root||allocation.correctionOf===root.id)&&
  allocation.propertyId===payout.propertyId&&allocation.terms.allocation&&JSON.stringify(allocation.terms)===JSON.stringify(e.agreement)&&
  isAllocatedRefund(revenues,payout),'Choose a recorded refund for this stay’s frozen native allocation',409)

 const entity=e.ledgerSetting?.legalEntity,primary=await sha(allocation.terms.ownerEmail.toLowerCase())
 const unreversed=(id:string)=>!e.journals.some(j=>j.reversalOf===id)
 const scope=(j:Evidence['journals'][number])=>j.legalEntity===entity&&unreversed(j.id)
 const receipt=e.journals.find(j=>j.sourceKey==='payout:'+payout.id)
 const activeReceipts=allocation.sourceIds.map(id=>{
  const original=e.journals.find(j=>j.sourceKey==='payout:'+id)
  return allocation===root?original:e.journals.find(j=>j.sourceType==='settlement-correction'&&original&&j.correctionOf===original.id)
 })
 need(entity&&activeReceipts.length&&activeReceipts.every(j=>j&&scope(j)&&j.ownerKey===primary&&j.lines.every(l=>['cash','ownerLiability','channelFees'].includes(l.account)))&&
  (!receipt||scope(receipt)&&receipt.ownerKey===primary&&receipt.lines.every(l=>['cash','ownerLiability','channelFees'].includes(l.account))),
  'Review cash settlement journals in the original legal entity and owner scope first',409)
 const activeGroup=e.journals.filter(j=>j.sourceId===allocation.id&&j.sourceType==='agreement-allocation')
 const expected=await revenuePostings(allocation,payout.date)
 need(activeGroup.length===expected.length&&expected.every(input=>activeGroup.some(j=>scope(j)&&j.sourceKey===input.sourceKey&&j.ownerKey===input.ownerKey&&
  JSON.stringify(j.lines)===JSON.stringify(input.lines.filter(l=>l.debitCents||l.creditCents)))),
  'Reconcile the original allocation journals before approving a refund',409)

 const prior=row.proposals.filter(p=>p.status==='approved'&&p.refund)
 need(!prior.some(p=>p.payoutId===payout.id)&&!e.journals.some(j=>j.sourceKey.startsWith('allocated-refund:'+payout.id+':')),'This refund already has an approved adjustment',409)
 need(prior.every(p=>p.journalIds?.every(id=>e.journals.some(j=>j.id===id&&scope(j)))),'Reconcile reversed or missing refund adjustments first',409)
 const {grossCents,feeCents,netCents}=payout
 need(grossCents<0&&netCents<=0&&netCents===grossCents-feeCents,'Use exact provider evidence for a negative rent refund',409)
 const grossBefore=allocation.totalCents+prior.reduce((sum,p)=>sum+p.source.grossCents,0)
 const rentBefore=allocation.rentCents+grossBefore-allocation.totalCents
 const feesBefore=allocation.parts.reduce((sum,p)=>sum+p.channelFeeCents,0)+prior.reduce((sum,p)=>sum+p.source.feeCents,0)
 need(rentBefore+grossCents>=0&&grossBefore+grossCents>0&&feesBefore+feeCents>=0,'The refund exceeds remaining allocated rent or returns more than the recorded fees',409)
 const before=revenueParts(allocation.terms,grossBefore,feesBefore,rentBefore,allocation.passThroughCents,allocation.taxCents)
 const after=revenueParts(allocation.terms,grossBefore+grossCents,feesBefore+feeCents,rentBefore+grossCents,allocation.passThroughCents,allocation.taxCents)
 const parts=after.map((part,i)=>({...part,grossCents:part.grossCents-before[i].grossCents,channelFeeCents:part.channelFeeCents-before[i].channelFeeCents,
  managementFeeCents:part.managementFeeCents-before[i].managementFeeCents,reserveCents:part.reserveCents-before[i].reserveCents,
  payableCents:part.payableCents-before[i].payableCents,taxCents:0}))

 const ownerEmails=new Set([allocation.terms.ownerEmail.toLowerCase(),...parts.map(part=>part.ownerEmail)])
 const frozen=c.data.statements.filter(s=>s.propertyId===row.propertyId&&s.status==='approved'&&s.source!=='recovery'&&
  (ownerEmails.has(s.ownerEmail.toLowerCase())||s.ownerAllocations?.some(o=>ownerEmails.has(o.email.toLowerCase()))))
 const lastFrozen=frozen.map(s=>s.month).sort().at(-1)
 const lastAllocation=activeGroup.map(j=>j.effectiveDate.slice(0,7)).sort().at(-1)??allocation.period
 // Keep refunds in sequence while advancing past frozen statements and closed periods.
 const earliest=[payout.date,receipt?.effectiveDate,lastFrozen&&nextMonth(lastFrozen)+'-01',nextMonth(lastAllocation)+'-01',prior.at(-1)?.effectiveDate]
  .filter((date):date is string=>!!date).sort().at(-1)!
 const closed=new Set((await c.db.prepare('SELECT month FROM cb_ledger_periods').all<{month:string}>()).results.map(p=>p.month))
 let effectiveDate=earliest
 while(closed.has(effectiveDate.slice(0,7)))effectiveDate=nextMonth(effectiveDate.slice(0,7))+'-01'

 const common={propertyId:row.propertyId,bookingId:row.bookingId,legalEntity:entity,sourceId:payout.id,sourceRevision:payout.revision,effectiveDate}
 const settlement={grossCents,feeCents,netCents}
 const postings:Posting[]=[]
 if(!receipt)postings.push({...common,sourceKey:'payout:'+payout.id,sourceType:'payout',ownerKey:primary,
  lines:[...leg('cash',-netCents),...leg('ownerLiability',grossCents),...leg('ownerLiability',-feeCents)]})
 // Move the recorded cash debit off the primary owner's payable and assign the exact deltas.
 postings.push({...common,sourceKey:'allocated-refund:'+payout.id+':source',sourceType:'allocated-refund-clearing',ownerKey:primary,settlement,
  lines:[...leg('allocationClearing',grossCents),...leg('allocationClearing',-feeCents),...leg('ownerLiability',-grossCents),...leg('ownerLiability',feeCents)]})
 for(const [i,part] of parts.entries()){
  const net=part.grossCents-part.channelFeeCents
  const lines=[...leg('allocationClearing',-part.grossCents),...leg('allocationClearing',part.channelFeeCents),...leg('ownerLiability',part.payableCents),...leg('managerRevenue',part.managementFeeCents),...leg('ownerReserves',part.reserveCents)]
  if(!lines.length)continue
  const original=activeGroup.find(j=>j.sourceKey==='allocation:'+allocation.id+':'+i)
  postings.push({...common,sourceKey:'allocated-refund:'+payout.id+':'+i,sourceType:'allocated-refund',ownerKey:await sha(part.ownerEmail),correctionOf:original?.id,
   settlement:{grossCents:part.grossCents,feeCents:part.channelFeeCents,netCents:net},lines})
 }
 const refund:RefundPlan={allocationId:allocation.id,agreementId:allocation.agreementId,parts,postings}
 return {effectiveDate,refund}
}
