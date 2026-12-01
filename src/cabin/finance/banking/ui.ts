import { h,panel,form,field,hidden,select,area,empty,money } from '../../ui/shared'
import type { Journal } from '../../ledger/types'
import type { Payout } from '../types'
import type { PayoutBatchPreview } from './payout-batch'
import { matchedJournalIds, type BankData, type PayoutBatch } from './types'
const confirm=(label:string)=>`<label class="check"><input type="checkbox" name="confirm" value="yes" required>${h(label)}</label>`
const evidence=()=>field('evidence','Source and review evidence')
const providerNames={airbnb:'Airbnb',vrbo:'Vrbo','booking.com':'Booking.com',stripe:'Stripe'}
const batchLabel=(batch:PayoutBatch)=>[providerNames[batch.source],batch.channelAccountName||batch.channelAccountId,batch.payoutId].filter(Boolean).join(' · ')
function payoutBatchChoices(payouts:Payout[],propertyId:string):[string,string][] {
 const choices=new Map<string,[string,string]>()
 for(const p of payouts)if(p.propertyId===propertyId&&p.payoutId){
  const key=JSON.stringify([p.source,p.channelAccountId,p.payoutId])
  if(!choices.has(key))choices.set(key,[p.id,batchLabel(p)])
 }
 return [...choices.values()]
}
function payoutBatchReview(review:PayoutBatchPreview){
 const rows=review.rows.map(r=>`<li>${h(r.reference)} · ${money(r.amountCents)} · ${r.journalId?`<a href="#journal-${h(r.journalId)}">Reservation journal</a>`:'Journal unavailable'}</li>`).join('')
 const approval=review.issues.length?`<ul>${review.issues.map(issue=>`<li>${h(issue)}</li>`).join('')}</ul>`:
  form('bank.match','ledger',hidden('id',review.statementId)+hidden('transactionId',review.transactionId)+hidden('batchPayoutId',review.batchPayoutId)+hidden('baseline',review.baseline)+confirm('I reviewed this deposit and all payout journals.'),'Approve payout batch match')
 return `<div class="record"><h4>Review payout batch · ${h(batchLabel(review.batch))}</h4><p>${h(review.bankDate)} · ${h(review.transactionId)} · ${h(review.bankReference)}</p><dl><dt>Bank deposit</dt><dd>${money(review.bankCents)}</dd><dt>Payout batch total</dt><dd>${money(review.totalCents)}</dd><dt>Difference (bank minus payout)</dt><dd>${money(review.differenceCents)}</dd></dl><ul>${rows}</ul>${approval}</div>`
}
export function bankPanels(s:any,preview?:PayoutBatchPreview){
 const b:BankData&{unassigned:Journal[]}=s.trustBank,can=(name:string)=>!s.actor.scope||s.actor.scope.actions.includes('*')||s.actor.scope.actions.includes(name)
 if(!b)return ''
 const used=new Set(b.matches.flatMap(matchedJournalIds))
 const homes=s.properties.filter((p:any)=>s.ledgerSettings.some((l:any)=>l.propertyId===p.id)).map((p:any)=>[p.id,p.name] as [string,string])
 const create=can('bank.account.create')&&homes.length?`<details><summary>Designate a bank account</summary>${form('bank.account.create','ledger',select('propertyId','Bank-account home',homes)+field('label','Account label')+field('institution','Bank institution')+field('lastFour','Last four account digits','text','','pattern="[0-9]{4}" maxlength="4" inputmode="numeric"')+select('purpose','Account designation',[['trust','Trust'],['operating','Operating']])+confirm('I verified this bank account’s designation and the home’s legal entity. Cabin does not custody funds.'),'Designate account')}</details>`:''
 const accounts=b.accounts.map(a=>{
  const statements=b.statements.filter(v=>v.accountId===a.id),assignments=b.assignments.filter(v=>v.accountId===a.id),assigned=assignments.map(v=>s.ledger.journals.find((j:any)=>j.id===v.journalId)).filter(Boolean)
  const batchChoices=payoutBatchChoices(s.payouts,a.propertyId)
  const cashChoices:[string,string][]=assigned.filter((j:Journal)=>j.lines.some(l=>l.account==='cash')&&!used.has(j.id)).map((j:Journal)=>[j.id,j.effectiveDate+' · '+j.sourceId])
  const assignment=can('bank.assign')&&b.unassigned.some(j=>j.propertyId===a.propertyId&&j.legalEntity===a.legalEntity)?form('bank.assign','ledger',hidden('id',a.id)+select('journalId','Unassigned journal',b.unassigned.filter(j=>j.propertyId===a.propertyId&&j.legalEntity===a.legalEntity).map(j=>[j.id,j.effectiveDate+' · '+j.sourceType+' · '+j.sourceId]))+evidence(),'Assign journal to account'):''
  const imported=statements.map(st=>{
   const matches=b.matches.filter(m=>m.statementId===st.id),reconciled=b.reconciliations.filter(r=>r.statementId===st.id).at(-1)
   const unmatched=st.transactions.filter(t=>!matches.some(m=>m.transactionId===t.id))
   const transactionChoice=(t:typeof unmatched[number]):[string,string]=>[t.id,t.date+' · '+money(t.amountCents)+' · '+t.reference]
   const match=can('bank.match')&&unmatched.length&&cashChoices.length?form('bank.match','ledger',hidden('id',st.id)+select('transactionId','Unmatched bank transaction',unmatched.map(transactionChoice))+select('journalId','Assigned cash journal',cashChoices),'Match exact bank amount'):''
   const deposits=unmatched.filter(t=>t.amountCents>0)
   const batchMatch=can('bank.match')&&deposits.length&&batchChoices.length?form('bank.match','ledger',hidden('id',st.id)+hidden('preview','yes')+select('transactionId','Unmatched bank deposit',deposits.map(transactionChoice))+select('batchPayoutId','Provider payout batch',batchChoices),'Preview payout batch match'):''
   const review=can('bank.match')&&preview?.statementId===st.id?payoutBatchReview(preview):''
   const matchedBatches=matches.map(m=>'batch' in m?`<div class="record"><h4>Matched payout batch · ${h(batchLabel(m.batch))}</h4><p>${h(m.transactionId)} · ${money(m.totalCents)}</p><ul>${m.journalIds.map(id=>`<li><a href="#journal-${h(id)}">Journal ${h(id)}</a></li>`).join('')}</ul></div>`:'').join('')
   const reconcile=can('bank.reconcile')?form('bank.reconcile','ledger',hidden('id',st.id)+evidence()+confirm('I reviewed every bank row, ledger attribution and owner liability control.'),'Reconcile statement'):''
   const controls=reconciled?`<p><strong>Reconciled</strong> · ${h(reconciled.createdAt)} · ${h(reconciled.evidence)}</p><dl><dt>Ledger cash</dt><dd>${money(reconciled.control.ledgerCashCents)}</dd><dt>Outstanding bank items</dt><dd>${money(reconciled.control.outstandingCents)}</dd><dt>Control difference</dt><dd>${money(reconciled.control.differenceCents)}</dd></dl><p>Frozen at reconciliation. New journals or matches require a fresh review before distribution approval.</p>${reconciled.control.owners.map(o=>`<div class="record"><h4>Owner reference ${h(o.ownerKey.slice(0,12))}</h4><dl><dt>Owner payable</dt><dd>${money(o.payableCents)}</dd><dt>Attributed cash</dt><dd>${money(o.cashCents)}</dd><dt>Receivables</dt><dd>${money(o.receivableCents)}</dd><dt>Owner reserves</dt><dd>${money(o.reservesCents)}</dd><dt>Guest advances</dt><dd>${money(o.advancesCents)}</dd><dt>Taxes payable</dt><dd>${money(o.taxCents)}</dd><dt>Vendor payable</dt><dd>${money(o.vendorCents)}</dd><dt>Manager income</dt><dd>${money(o.managerCents)}</dd><dt>Owner control difference</dt><dd>${money(o.controlDifferenceCents)}</dd></dl>${s.actor.role==='owner'&&a.purpose==='trust'?`<details><summary>Review an owner distribution plan</summary><p>Approval reserves a plan only. No ACH is submitted. A licensed partner, verified payee and fresh execution approval are still required.</p>${form('bank.distribution.approve','ledger',hidden('id',reconciled.id)+hidden('ownerKey',o.ownerKey)+field('amountCents','Planned distribution (USD cents)','number','','min="1" step="1"')+field('reserveCents','Additional retained reserve (USD cents)','number','0','min="0" step="1"')+evidence()+confirm('I approve this exact owner, account, amount and retained reserve as an unexecuted plan.'),'Approve unexecuted plan')}</details>`:''}</div>`).join('')}`:'<p>Not reconciled. Review all bank rows and ledger assignments.</p>'
   return `<article class="record"><h3>Statement ${h(st.reference)}</h3><p>${h(st.from)} to ${h(st.until)} · ${h(st.evidence)}</p><dl><dt>Bank opening</dt><dd>${money(st.openingCents)}</dd><dt>Bank closing</dt><dd>${money(st.closingCents)}</dd><dt>Matched transactions</dt><dd>${matches.length} of ${st.transactions.length}</dd></dl><ul>${st.transactions.map(t=>`<li>${h(t.date)} · ${h(t.id)} · ${money(t.amountCents)} · ${h(t.reference)} · ${matches.some(m=>m.transactionId===t.id)?'matched':'unmatched'}</li>`).join('')}</ul>${match}${batchMatch}${review}${matchedBatches}${reconcile}${controls}</article>`
  }).join('')
  const importForm=can('bank.statement.import')?`<details><summary>Import an actual bank statement</summary><p>Use Transaction ID,Date,Amount,Reference. Amounts are signed USD: deposits positive, withdrawals negative. Include only statement evidence; omit full bank/routing details.</p>${form('bank.statement.import','ledger',hidden('id',a.id)+field('reference','Bank statement reference')+field('from','Statement period start','date')+field('until','Statement period end','date')+field('opening','Opening balance (USD)','text')+field('closing','Closing balance (USD)','text')+evidence()+area('csv','Bank transactions CSV')+confirm('This is an actual bank statement, not a forecast or processor payout.'),'Import bank statement')}</details>`:''
  return `<section class="panel" id="bank-${h(a.id)}"><h2>${h(a.label)}</h2><p>${h(a.institution)} · ending ${h(a.lastFour)} · ${h(a.purpose)} · ${h(a.legalEntity)}</p><p>${h(s.properties.find((p:any)=>p.id===a.propertyId)?.name)} · ${assignments.length} attributed journals.</p>${assignment}${importForm}${imported||empty('No bank statements imported.')}</section>`
 }).join('')
 const plans=b.plans.map(p=>`<article class="record"><h3>${h(b.accounts.find(a=>a.id===p.accountId)?.label)} · ${money(p.amountCents)}</h3><p>Owner reference ${h(p.ownerKey.slice(0,12))} · ${b.cancellations.some(c=>c.planId===p.id)?'Cancelled before execution':p.restorePaused?'Restored history — execution paused':'Approved plan — awaiting banking partner'}</p><p>${h(p.evidence)} · ${h(p.createdAt)} · ${h(p.createdBy)}</p><p>No ACH submitted; no cash or owner liability posting created.</p>${s.actor.role==='owner'&&!b.cancellations.some(c=>c.planId===p.id)?form('bank.distribution.cancel','ledger',hidden('cancelPlanId',p.id)+evidence()+confirm('Cancel this unexecuted plan and release its internal reservation.'),'Cancel unexecuted plan'):''}</article>`).join('')
 return panel('Trust-bank reconciliation','<p>Designated USD accounts retain source-backed bank statements, exact journal attribution and owner liability controls. Bank matching does not post a second payment. Reconciliation snapshots preserve their original sources.</p>'+create)+accounts+(plans?panel('Owner distribution plans',plans):'')
}
