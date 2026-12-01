import assert from 'node:assert/strict'
import { homeDay } from './home-calendar.mjs'
export async function populateBankArchive(h){
 const home=await h.cmd('property.save',{name:'Zinnia Bank Archive',ownerName:'Bank Archive Owner',ownerEmail:'bank-owner@stay.example',commissionBps:0})
 await h.cmd('ledger.configure',{propertyId:home.id,legalEntity:'Zinnia Owner Trust'})
 const reservation=await h.cmd('reservation.request',{propertyId:home.id,channel:'direct',guestName:'Archive Bank Guest',start:homeDay(80,'America/New_York'),end:homeDay(82,'America/New_York')})
 const entries=[]
 for(const [n,operation] of ['earn','payment'].entries())entries.push(await h.cmd('ledger.post',{propertyId:home.id,bookingId:reservation.bookingId,operation,amountCents:10000,sourceId:'synthetic-cabin-bank-'+n,sourceRevision:'synthetic-cabin-1',effectiveDate:'2026-10-02'}))
 const account=await h.cmd('bank.account.create',{propertyId:home.id,label:'Archive owner trust',institution:'Community Bank',lastFour:'7392',purpose:'trust',confirm:'yes'})
 for(const j of entries)await h.cmd('bank.assign',{id:account.id,journalId:j.id,evidence:'Original archived bank attribution'})
 const statement=await h.cmd('bank.statement.import',{id:account.id,reference:'synthetic-cabin-20',from:'2026-10-01',until:'2026-10-31',opening:'0.00',closing:'100.00',evidence:'Original bank statement custody evidence',confirm:'yes',csv:'Transaction ID,Date,Amount,Reference\nsynthetic-cabin-21,2026-10-03,100.00,Original bank receipt\n'})
 await h.cmd('bank.match',{id:statement.id,transactionId:'synthetic-cabin-21',journalId:entries[1].id})
 const reconciliation=await h.cmd('bank.reconcile',{id:statement.id,confirm:'yes',evidence:'Original bank-ledger-owner review'})
 const approve=(id,amountCents,evidence)=>h.cmd('bank.distribution.approve',{id,ownerKey:entries[0].ownerKey,amountCents,reserveCents:1000,confirm:'yes',evidence})
 const paidPlan=await approve(reconciliation.id,5000,'Approval for original owner distribution')
 const importMovement=(month,days,opening,closing,id,amount,reference)=>h.cmd('bank.statement.import',{
  id:account.id,reference:`Archive bank ${month}`,from:`${month}-01`,until:`${month}-${days}`,opening,closing,
  evidence:`Original bank custody evidence for ${month}`,confirm:'yes',
  csv:`Transaction ID,Date,Amount,Reference\n${id},${month}-03,${amount},${reference}\n`,
 })
 const november=await importMovement('2026-11',30,'100.00','50.00','archive-distribution','-50.00','Owner payment')
 const paidInput={id:paidPlan.id,statementId:november.id,transactionId:'archive-distribution',evidence:'Matched bank payment reference',confirm:'yes'}
 const paid=await h.cmd('bank.distribution.match',paidInput)
 const novemberControl=await h.cmd('bank.reconcile',{id:november.id,confirm:'yes',evidence:'Reconciled original owner distribution'})
 const december=await importMovement('2026-12',31,'50.00','100.00','archive-return','50.00','Owner payment returned')
 const returnInput={id:paidPlan.id,statementId:december.id,transactionId:'archive-return',evidence:'Matched bank return notice',confirm:'yes'}
 const returned=await h.cmd('bank.distribution.return',returnInput)
 const decemberControl=await h.cmd('bank.reconcile',{id:december.id,confirm:'yes',evidence:'Reconciled original owner return'})
 const plan=await approve(decemberControl.id,1000,'Original unexecuted owner plan')
 const journals=(await h.state()).ledger.journals.filter(j=>j.bankDistribution)
 assert.deepEqual(journals.map(j=>j.id).sort(),[paid.journalId,returned.journalId].sort())
 return {account,statements:[statement,november,december],reconciliations:[reconciliation,novemberControl,decemberControl],plans:[plan,paidPlan],paid,returned,paidInput,returnInput,journals}
}
export async function checkBankArchive(h,cookie,proof){
 const state=await h.state(cookie),bank=state.trustBank
 assert.deepEqual(bank.accounts.find(a=>a.id===proof.account.id),proof.account)
 assert.deepEqual(bank.statements.filter(s=>s.accountId===proof.account.id),proof.statements)
 for(const reconciliation of proof.reconciliations)assert.deepEqual(bank.reconciliations.find(r=>r.id===reconciliation.id),reconciliation)
 for(const plan of proof.plans)assert.deepEqual(bank.plans.find(p=>p.id===plan.id),{...plan,restorePaused:true})
 for(const match of [proof.paid,proof.returned])assert.deepEqual(bank.matches.find(m=>m.id===match.id),match)
 assert.deepEqual(state.ledger.journals.filter(j=>j.bankDistribution),proof.journals)
}
export async function reviewBankArchive(h,cookie,proof){
 assert.deepEqual(await h.cmd('bank.distribution.match',proof.paidInput,cookie),proof.paid)
 assert.deepEqual(await h.cmd('bank.distribution.return',proof.returnInput,cookie),proof.returned)
 const pending=proof.plans[0]
 const later=await h.cmd('bank.statement.import',{id:proof.account.id,reference:'January bank after restore',from:'2027-01-01',until:'2027-01-31',opening:'100.00',closing:'90.00',evidence:'New bank statement custody',confirm:'yes',csv:'Transaction ID,Date,Amount,Reference\nrestore-debit,2027-01-03,-10.00,Synthetic owner payment\n'},cookie)
 await h.cmd('bank.distribution.match',{...proof.paidInput,id:pending.id,statementId:later.id,transactionId:'restore-debit'},cookie,409)
 assert.deepEqual((await h.state(cookie)).ledger.journals.filter(j=>j.bankDistribution),proof.journals)
}
