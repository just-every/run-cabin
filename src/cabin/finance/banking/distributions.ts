import { type Context,need,owner,text,integer,sha } from '../../model'
import { journals,post } from '../../ledger/store'
import { credit,debit } from '../../ledger/types'
import { control,net,ownerControls } from './reconciliation'
import { accountIn,base,retain } from './store'
import { distributionMatch,unexecutedPlan,type BankData,type DistributionMovement,type DistributionPlan,type OwnerControl } from './types'

function requireOwnerFunds(row:OwnerControl|undefined,amountCents:number,reserveCents:number,held:DistributionPlan[]){
 need(row,'Owner funds not found in this bank account',409)
 const ownHeld=held.filter(d=>d.ownerKey===row.ownerKey)
 const retainedReserve=Math.max(reserveCents,...ownHeld.map(d=>d.reserveCents))
 const cashAvailable=row.cashCents-Math.max(0,row.advancesCents)-Math.max(0,row.taxCents)-Math.max(0,row.vendorCents)-Math.max(0,row.reservesCents)-Math.max(0,row.guestCreditsCents)-Math.max(0,row.managerCents)
 need(amountCents+retainedReserve+ownHeld.reduce((n,d)=>n+d.amountCents,0)<=Math.min(row.payableCents,cashAvailable),'This owner has insufficient reconciled, unreserved funds; another owner’s money cannot be used',409)
}

export async function distributionPlan(c:Context,data:BankData,p:Record<string,unknown>){
 owner(c.actor)
 if(p.cancelPlanId){
  const plan=data.plans.find(d=>d.id===p.cancelPlanId);need(plan,'Distribution plan not found',404)
  const existing=data.cancellations.find(d=>d.planId===plan.id);if(existing)return existing
  need(!distributionMatch(data,plan.id,'debit'),'This distribution has a matched debit. Link the bank credit if it was returned.',409)
  need(p.confirm==='yes','Confirm cancellation of this unexecuted distribution plan')
  return retain(c,data,'cancellations',{...base(c,plan.propertyId),planId:plan.id,evidence:text(p.evidence,'cancellation reason',1000)})
 }
 need(p.confirm==='yes','Explicit owner approval is required for this exact distribution plan')
 const reconciliation=data.reconciliations.find(r=>r.id===p.id);need(reconciliation,'Bank reconciliation not found',404)
 const account=accountIn(data,reconciliation.accountId);need(account.purpose==='trust','Owner distributions require a designated trust account',409)
 const statement=data.statements.find(s=>s.id===reconciliation.statementId)!,all=await journals(c.db)
 const accountStatements=data.statements.filter(s=>s.accountId===account.id)
 need(!accountStatements.some(s=>s.until>statement.until),'Reconcile the latest bank statement before approving a distribution',409)
 const current=await control(data,statement,all)
 need(current.baseline===reconciliation.control.baseline,'Bank or ledger evidence changed. Reconcile the current account before approving a distribution',409)
 const assignments=new Map(data.assignments.map(a=>[a.journalId,a.accountId]))
 need(!all.some(j=>j.propertyId===account.propertyId&&j.legalEntity===account.legalEntity&&j.effectiveDate>statement.until&&(!assignments.has(j.id)||assignments.get(j.id)===account.id)),'Later ledger activity needs a newer bank reconciliation',409)
 const matchedRows=new Set(data.matches.filter(m=>m.accountId===account.id).map(m=>m.transactionId))
 need(accountStatements.every(s=>s.transactions.every(t=>matchedRows.has(t.id))),'Match outstanding bank rows from every imported statement before approving a distribution',409)
 need(current.outstandingJournalIds.length===0,'Outstanding bank items must clear before a distribution plan can reserve funds',409)
 const ownerKey=text(p.ownerKey,'owner ledger reference',64),amountCents=integer(Number(p.amountCents),'distribution USD cents',1),reserveCents=integer(Number(p.reserveCents),'additional retained reserve USD cents',0)
 const evidence=text(p.evidence,'distribution approval evidence',1000)
 const held=data.plans.filter(d=>d.accountId===account.id&&unexecutedPlan(data,d))
 const existing=held.find(d=>d.reconciliationId===reconciliation.id&&d.ownerKey===ownerKey)
 if(existing){need(existing.amountCents===amountCents&&existing.reserveCents===reserveCents&&existing.evidence===evidence,'This exact approval already has another amount or evidence; cancel the unexecuted plan before replacing it',409);return existing}
 requireOwnerFunds(current.owners.find(o=>o.ownerKey===ownerKey),amountCents,reserveCents,held)
 need(amountCents+held.reduce((n,d)=>n+d.amountCents,0)<=current.bankClosingCents,'The bank account lacks unreserved reconciled funds',409)
 const plan:DistributionPlan={...base(c,account.propertyId),accountId:account.id,reconciliationId:reconciliation.id,ownerKey,amountCents,reserveCents,evidence,status:'approved_awaiting_partner',baseline:current.baseline}
 return retain(c,data,'plans',plan)
}

export async function recordDistribution(c:Context,data:BankData,plan:DistributionPlan,movement:DistributionMovement,p:Record<string,unknown>){
 need(p.confirm==='yes','Confirm the exact bank row and its relationship to this owner distribution')
 const account=accountIn(data,plan.accountId)
 const statement=data.statements.find(s=>s.id===p.statementId&&s.accountId===account.id)
 need(statement,'Choose an imported bank statement for the approved trust account',404)
 const transaction=statement.transactions.find(t=>t.id===p.transactionId)
 need(transaction,'Bank transaction not found',404)
 const evidence=text(p.evidence,'distribution bank match evidence',1000)
 const existing=distributionMatch(data,plan.id,movement)
 if(existing){
  need(existing.statementId===statement.id&&existing.transactionId===transaction.id&&existing.distribution?.evidence===evidence,'This distribution already has different immutable bank evidence',409)
  return existing
 }
 const returning=movement==='return'
 const paid=distributionMatch(data,plan.id,'debit')
 need(returning?paid:unexecutedPlan(data,plan),returning?'Match the distribution debit before linking a return':'This plan is no longer an active unexecuted approval',409)
 const approval=data.reconciliations.find(r=>r.id===plan.reconciliationId)
 const originalStatement=data.statements.find(s=>s.id===(returning?paid?.statementId:approval?.statementId))
 const after=returning?originalStatement?.transactions.find(t=>t.id===paid?.transactionId)?.date:originalStatement?.until
 need(after&&transaction.date>after,returning?'The return credit must be dated after the matched debit':'The distribution debit must be dated after the approved reconciliation period',409)
 need(transaction.amountCents===(returning?plan.amountCents:-plan.amountCents),returning?'The bank credit must equal the full matched distribution':'The bank debit must equal the approved distribution',409)
 need(!data.matches.some(m=>m.statementId===statement.id&&m.transactionId===transaction.id),'This bank transaction already has an immutable match',409)

 const month=transaction.date.slice(0,7)
 const frozen=c.data.statements.filter(s=>s.propertyId===plan.propertyId&&s.status==='approved'&&s.source!=='recovery'&&(s.month>month||s.month===month&&!s.close))
 for(const s of frozen){
  const keys=await Promise.all([s.ownerEmail,...(s.ownerAllocations??[]).map(o=>o.email)].map(email=>sha(email.trim().toLowerCase())))
  need(!keys.includes(plan.ownerKey),'This bank date precedes a frozen owner balance or falls in a legacy frozen month',409)
 }
 const all=await journals(c.db)
 const assignments=new Map(data.assignments.map(a=>[a.journalId,a.accountId]))
 const matches=new Set(data.matches.map(m=>m.journalId))
 const ownerJournals=all.filter(j=>j.propertyId===account.propertyId&&j.legalEntity===account.legalEntity&&j.ownerKey===plan.ownerKey)
 const manualDistributionIds=new Set(ownerJournals.filter(j=>j.sourceType==='distribution'&&!j.bankDistribution).map(j=>j.id))
 const alreadyPosted=ownerJournals.some(j=>
  (manualDistributionIds.has(j.id)||j.reversalOf&&manualDistributionIds.has(j.reversalOf))&&
  j.effectiveDate<=statement.until&&!matches.has(j.id)&&(!assignments.has(j.id)||assignments.get(j.id)===account.id)&&
  net(j,'cash')===transaction.amountCents&&net(j,'ownerLiability')===-transaction.amountCents)
 need(!alreadyPosted,'Review the existing distribution journal before posting this bank row',409)
 const original=all.find(j=>j.id===paid?.journalId)
 if(returning){
  need(original&&!all.some(j=>j.reversalOf===original.id),'The matched distribution journal is missing or was already reversed',409)
 }else{
  const throughDate=ownerJournals.filter(j=>j.effectiveDate<=transaction.date)
  need(throughDate.every(j=>assignments.has(j.id)),'Assign this owner’s outstanding journals before matching the distribution debit',409)
  const [row]=ownerControls(throughDate.filter(j=>assignments.get(j.id)===account.id))
  const otherPlans=data.plans.filter(d=>d.accountId===account.id&&d.id!==plan.id&&unexecutedPlan(data,d))
  requireOwnerFunds(row,plan.amountCents,plan.reserveCents,otherPlans)
 }
 const match=base(c,account.propertyId)
 const journal=await post(c,{
  propertyId:account.propertyId,bookingId:'',ownerKey:plan.ownerKey,legalEntity:account.legalEntity,
  effectiveDate:transaction.date,sourceType:returning?'distribution-return':'distribution',
  sourceKey:`bank-distribution:${plan.id}:${movement}`,sourceId:match.id,sourceRevision:statement.revision,
  bankDistribution:{planId:plan.id,statementId:statement.id,transactionId:transaction.id},
  reversalOf:original?.id,
  lines:original?original.lines.map(l=>({...l,debitCents:l.creditCents,creditCents:l.debitCents})):
   [debit('ownerLiability',plan.amountCents),credit('cash',plan.amountCents)],
 })
 retain(c,data,'assignments',{...base(c,account.propertyId),accountId:account.id,journalId:journal.id,evidence})
 return retain(c,data,'matches',{...match,accountId:account.id,statementId:statement.id,transactionId:transaction.id,journalId:journal.id,distribution:{planId:plan.id,movement,evidence}})
}
