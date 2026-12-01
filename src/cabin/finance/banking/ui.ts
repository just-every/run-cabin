import { h,panel,form,field,hidden,select,area,empty,money } from '../../ui/shared'
import { distributionMatch,unexecutedPlan,type BankData,type BankMatch,type DistributionPlan } from './types'
const confirm=(label:string)=>`<label class="check"><input type="checkbox" name="confirm" value="yes" required>${h(label)}</label>`
const evidence=()=>field('evidence','Source and review evidence')
function distributionCard(b:BankData,p:DistributionPlan,owner:boolean){
 const paid=distributionMatch(b,p.id,'debit'),returned=distributionMatch(b,p.id,'return')
 const open=unexecutedPlan(b,p),cancelled=b.cancellations.some(c=>c.planId===p.id)
 const status=returned?'Returned · bank credit matched':paid?'Paid · bank debit matched':cancelled?'Cancelled before payment':p.restorePaused?'Restored approval · inactive':'Approved plan — awaiting banking partner'
 const account=b.accounts.find(a=>a.id===p.accountId)
 const describe=(match:BankMatch|undefined,label:string)=>{
  if(!match)return ''
  const statement=b.statements.find(s=>s.id===match.statementId),row=statement?.transactions.find(t=>t.id===match.transactionId)
  return `<p><a href="#journal-${h(match.journalId)}">${label}</a> · ${h(row?.date)} · ${h(row?.reference)} · ${h(match.distribution?.evidence)}</p>`
 }
 let record=''
 if(owner&&(open||paid&&!returned)){
  const approved=b.reconciliations.find(r=>r.id===p.reconciliationId)
  const source=b.statements.find(s=>s.id===(paid?paid.statementId:approved?.statementId))
  const after=paid?source?.transactions.find(t=>t.id===paid.transactionId)?.date:source?.until
  const amount=paid?p.amountCents:-p.amountCents
  const label=paid?'Link return credit':'Match distribution debit'
  const forms=b.statements.filter(s=>s.accountId===p.accountId).map(s=>{
   const rows=s.transactions.filter(t=>after&&t.date>after&&t.amountCents===amount&&!b.matches.some(m=>m.statementId===s.id&&m.transactionId===t.id))
   if(!rows.length)return ''
   return `<details><summary>${label} · ${h(s.reference)}</summary>${form(paid?'bank.distribution.return':'bank.distribution.match','ledger',hidden('id',p.id)+hidden('statementId',s.id)+select('transactionId',paid?'Bank return credit':'Bank distribution debit',rows.map(t=>[t.id,t.date+' · '+money(t.amountCents)+' · '+t.reference+' · '+t.id]))+evidence()+confirm(paid?'This bank credit returned the full recorded distribution.':'This bank debit paid the approved owner and amount.'),label)}</details>`
  }).join('')
  record=forms||`<p>${paid?'Import the bank statement containing the return credit to link it here.':'Import the bank statement containing the distribution debit to match it here.'}</p>`
 }
 const cancel=owner&&!paid&&!cancelled?form('bank.distribution.cancel','ledger',hidden('cancelPlanId',p.id)+evidence()+confirm('Cancel this unexecuted plan and release its internal reservation.'),'Cancel unexecuted plan'):''
 return `<article class="record"><h3>${h(account?.label)} · ${money(p.amountCents)}</h3><p>Owner reference ${h(p.ownerKey.slice(0,12))} · ${status}</p><p>${h(p.evidence)} · ${h(p.createdAt)} · ${h(p.createdBy)}</p>${describe(paid,'Distribution debit journal')}${describe(returned,'Return credit journal')}${record}${cancel}</article>`
}
export function bankPanels(s:any){
 const b:BankData&{unassigned:any[]}=s.trustBank,can=(name:string)=>!s.actor.scope||s.actor.scope.actions.includes('*')||s.actor.scope.actions.includes(name)
 if(!b)return ''
 const homes=s.properties.filter((p:any)=>s.ledgerSettings.some((l:any)=>l.propertyId===p.id)).map((p:any)=>[p.id,p.name] as [string,string])
 const create=can('bank.account.create')&&homes.length?`<details><summary>Designate a bank account</summary>${form('bank.account.create','ledger',select('propertyId','Bank-account home',homes)+field('label','Account label')+field('institution','Bank institution')+field('lastFour','Last four account digits','text','','pattern="[0-9]{4}" maxlength="4" inputmode="numeric"')+select('purpose','Account designation',[['trust','Trust'],['operating','Operating']])+confirm('I verified this bank account’s designation and the home’s legal entity. Cabin does not custody funds.'),'Designate account')}</details>`:''
 const accounts=b.accounts.map(a=>{
  const statements=b.statements.filter(v=>v.accountId===a.id),assignments=b.assignments.filter(v=>v.accountId===a.id),assigned=assignments.map(v=>s.ledger.journals.find((j:any)=>j.id===v.journalId)).filter(Boolean)
  const assignment=can('bank.assign')&&b.unassigned.some(j=>j.propertyId===a.propertyId&&j.legalEntity===a.legalEntity)?form('bank.assign','ledger',hidden('id',a.id)+select('journalId','Unassigned journal',b.unassigned.filter(j=>j.propertyId===a.propertyId&&j.legalEntity===a.legalEntity).map(j=>[j.id,j.effectiveDate+' · '+j.sourceType+' · '+j.sourceId]))+evidence(),'Assign journal to account'):''
  const imported=statements.map(st=>{
   const matches=b.matches.filter(m=>m.statementId===st.id),reconciled=b.reconciliations.filter(r=>r.statementId===st.id).at(-1)
   const match=can('bank.match')&&st.transactions.some(t=>!matches.some(m=>m.transactionId===t.id))&&assigned.length?form('bank.match','ledger',hidden('id',st.id)+select('transactionId','Unmatched bank transaction',st.transactions.filter(t=>!matches.some(m=>m.transactionId===t.id)).map(t=>[t.id,t.date+' · '+money(t.amountCents)+' · '+t.reference]))+select('journalId','Assigned cash journal',assigned.filter((j:any)=>j.lines.some((l:any)=>l.account==='cash')&&!b.matches.some(m=>m.journalId===j.id)).map((j:any)=>[j.id,j.effectiveDate+' · '+j.sourceId])),'Match exact bank amount'):''
   const reconcile=can('bank.reconcile')?form('bank.reconcile','ledger',hidden('id',st.id)+evidence()+confirm('I reviewed every bank row, ledger attribution and owner liability control.'),'Reconcile statement'):''
   const controls=reconciled?`<p><strong>Reconciled</strong> · ${h(reconciled.createdAt)} · ${h(reconciled.evidence)}</p><dl><dt>Ledger cash</dt><dd>${money(reconciled.control.ledgerCashCents)}</dd><dt>Outstanding bank items</dt><dd>${money(reconciled.control.outstandingCents)}</dd><dt>Control difference</dt><dd>${money(reconciled.control.differenceCents)}</dd></dl><p>Frozen at reconciliation. New journals or matches require a fresh review before distribution approval.</p>${reconciled.control.owners.map(o=>`<div class="record"><h4>Owner reference ${h(o.ownerKey.slice(0,12))}</h4><dl><dt>Owner payable</dt><dd>${money(o.payableCents)}</dd><dt>Attributed cash</dt><dd>${money(o.cashCents)}</dd><dt>Receivables</dt><dd>${money(o.receivableCents)}</dd><dt>Owner reserves</dt><dd>${money(o.reservesCents)}</dd><dt>Guest advances</dt><dd>${money(o.advancesCents)}</dd><dt>Taxes payable</dt><dd>${money(o.taxCents)}</dd><dt>Vendor payable</dt><dd>${money(o.vendorCents)}</dd><dt>Manager income</dt><dd>${money(o.managerCents)}</dd><dt>Owner control difference</dt><dd>${money(o.controlDifferenceCents)}</dd></dl>${s.actor.role==='owner'&&a.purpose==='trust'&&st.id===statements.at(-1)?.id?`<details><summary>Review an owner distribution plan</summary><p>Approval reserves a plan only. No ACH is submitted. A licensed partner, verified payee and fresh execution approval are still required.</p>${form('bank.distribution.approve','ledger',hidden('id',reconciled.id)+hidden('ownerKey',o.ownerKey)+field('amountCents','Planned distribution (USD cents)','number','','min="1" step="1"')+field('reserveCents','Additional retained reserve (USD cents)','number','0','min="0" step="1"')+evidence()+confirm('I approve this exact owner, account, amount and retained reserve as an unexecuted plan.'),'Approve unexecuted plan')}</details>`:''}</div>`).join('')}`:'<p>Not reconciled. Review all bank rows and ledger assignments.</p>'
   return `<article class="record"><h3>Statement ${h(st.reference)}</h3><p>${h(st.from)} to ${h(st.until)} · ${h(st.evidence)}</p><dl><dt>Bank opening</dt><dd>${money(st.openingCents)}</dd><dt>Bank closing</dt><dd>${money(st.closingCents)}</dd><dt>Matched transactions</dt><dd>${matches.length} of ${st.transactions.length}</dd></dl><ul>${st.transactions.map(t=>`<li>${h(t.date)} · ${h(t.id)} · ${money(t.amountCents)} · ${h(t.reference)} · ${matches.some(m=>m.transactionId===t.id)?'matched':'unmatched'}</li>`).join('')}</ul>${match}${reconcile}${controls}</article>`
  }).join('')
  const importForm=can('bank.statement.import')?`<details><summary>Import an actual bank statement</summary><p>Use Transaction ID,Date,Amount,Reference. Amounts are signed USD: deposits positive, withdrawals negative. For a statement with no activity, enter just the header and equal balances. Omit full bank and routing details.</p>${form('bank.statement.import','ledger',hidden('id',a.id)+field('reference','Bank statement reference')+field('from','Statement period start','date')+field('until','Statement period end','date')+field('opening','Opening balance (USD)','text')+field('closing','Closing balance (USD)','text')+evidence()+area('csv','Bank transactions CSV')+confirm('This is an actual bank statement, not a forecast or processor payout.'),'Import bank statement')}</details>`:''
  return `<section class="panel" id="bank-${h(a.id)}"><h2>${h(a.label)}</h2><p>${h(a.institution)} · ending ${h(a.lastFour)} · ${h(a.purpose)} · ${h(a.legalEntity)}</p><p>${h(s.properties.find((p:any)=>p.id===a.propertyId)?.name)} · ${assignments.length} attributed journals.</p>${assignment}${importForm}${imported||empty('No bank statements imported.')}</section>`
 }).join('')
 const plans=b.plans.map(p=>distributionCard(b,p,s.actor.role==='owner')).join('')
 return panel('Trust-bank reconciliation','<p>Designated USD accounts retain source-backed bank statements, exact journal attribution and owner liability controls. Bank matching does not post a second payment. Reconciliation snapshots preserve their original sources.</p>'+create)+accounts+(plans?panel('Owner distribution plans',plans):'')
}
