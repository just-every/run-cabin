import { type Context, need, sha } from '../../model'
import type { Journal } from '../../ledger/types'
import { permitsProperty } from '../../permissions/policy'
import { sumCents } from '../csv'
import { net } from './reconciliation'
import { accountIn, base, retain } from './store'
import { matchedJournalIds, type BankData, type BankStatement, type PayoutBatch } from './types'

export const isPayoutBatchPreview = (name:string, input:Record<string,unknown>) => name==='bank.match'&&input.preview==='yes'

async function reviewPayoutBatch(c:Context, data:BankData, statement:BankStatement, all:Journal[], input:Record<string,unknown>) {
 const transaction=statement.transactions.find(t=>t.id===input.transactionId)
 need(transaction,'Bank transaction not found',404)
 need(transaction.amountCents>0,'Choose a bank deposit for this payout batch',409)
 const selected=c.data.payouts.find(p=>p.id===input.batchPayoutId&&p.propertyId===statement.propertyId&&p.payoutId)
 need(selected,'Provider payout batch not found for this bank account',404)
 const {source,payoutId,channelAccountId}=selected
 const related=c.data.payouts.filter(p=>p.source===source&&p.payoutId===payoutId)
 const payouts=related.filter(p=>p.channelAccountId===channelAccountId).sort((a,b)=>a.id.localeCompare(b.id))
 const ambiguous=related.filter(p=>p.channelAccountId!==channelAccountId&&(!p.channelAccountId||!channelAccountId))
 need([...payouts,...ambiguous].every(p=>p.propertyId!==null&&permitsProperty(c.actor,p.propertyId)),
  'Provider payout batch not found for this bank account',404)
 // Identical payout IDs from explicitly different accounts are independent. An
 // unattributed line sharing a batch ID cannot be safely divided between them.
 need(!ambiguous.length,'Provider account attribution is incomplete for this payout batch',409)
 need(payouts.every(p=>p.propertyId===statement.propertyId),'The complete payout batch must belong to this bank account’s home',409)
 const batch:PayoutBatch={source,payoutId,channelAccountId,channelAccountName:payouts.find(p=>p.channelAccountName)?.channelAccountName}
 const account=accountIn(data,statement.accountId)
 const bySource=new Map(all.map(j=>[j.sourceKey,j]))
 const reversed=new Set(all.map(j=>j.reversalOf).filter(Boolean))
 const assignments=new Map(data.assignments.map(a=>[a.journalId,a.accountId]))
 const used=new Set(data.matches.flatMap(matchedJournalIds))
 const existing=data.matches.find(m=>m.statementId===statement.id&&m.transactionId===transaction.id)
 const issues:string[]=[]
 const rows=payouts.map(p=>{
  const journal=bySource.get('payout:'+p.id)
  const eligible=p.match==='matched'&&journal&&journal.bookingId===p.bookingId&&journal.propertyId===account.propertyId&&
   journal.legalEntity===account.legalEntity&&journal.effectiveDate<=statement.until&&!reversed.has(journal.id)&&net(journal,'cash')===p.netCents
  if(!eligible)issues.push('Every settlement line needs an unreversed reservation journal for this home, legal entity and statement period.')
  else if(used.has(journal.id))issues.push('A payout journal already matched a bank transaction.')
  else if(assignments.get(journal.id)!==account.id)issues.push('Assign every payout journal to this exact bank account first.')
  return {payoutLineId:p.id,revision:p.revision,reference:p.reference,bookingId:p.bookingId,amountCents:p.netCents,journalId:eligible?journal.id:null}
 })
 const totalCents=sumCents(rows.map(r=>r.amountCents))
 const differenceCents=sumCents([transaction.amountCents,-totalCents])
 const baseline=await sha(JSON.stringify({accountId:account.id,statementId:statement.id,transaction,batch,rows}))
 if(existing)issues.unshift('This bank transaction already has an immutable match.')
 if(differenceCents)issues.unshift('The bank deposit must exactly match the payout batch total.')
 return {statementId:statement.id,transactionId:transaction.id,bankDate:transaction.date,bankReference:transaction.reference,
  batchPayoutId:selected.id,batch,bankCents:transaction.amountCents,
  totalCents,differenceCents,rows,baseline,issues:[...new Set(issues)],existing}
}

export type PayoutBatchPreview = Omit<Awaited<ReturnType<typeof reviewPayoutBatch>>,'existing'>

export async function matchPayoutBatch(c:Context, data:BankData, statement:BankStatement, all:Journal[], input:Record<string,unknown>) {
 const {existing,...review}=await reviewPayoutBatch(c,data,statement,all,input)
 if(isPayoutBatchPreview('bank.match',input))return review
 need(input.confirm==='yes','Confirm the exact bank deposit and payout batch match')
 need(input.baseline===review.baseline,'The payout batch or bank evidence changed. Preview the match again.',409)
 if(existing&&'batch' in existing&&existing.baseline===review.baseline)return existing
 need(!review.issues.length,review.issues[0],409)
 return retain(c,data,'matches',{...base(c,statement.propertyId),accountId:statement.accountId,statementId:statement.id,
  transactionId:review.transactionId,batch:review.batch,journalIds:review.rows.map(r=>r.journalId!),totalCents:review.totalCents,baseline:review.baseline})
}
