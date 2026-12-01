import { test } from 'node:test'
import assert from 'node:assert/strict'
import { run } from './harness.mjs'

test('FIN-001: reservation funds remain balanced, scoped and source-linked through a closed-period correction',()=>run(async h=>{
 const home=await h.cmd('property.save',{name:'Pine Ridge Cabin',ownerName:'Morgan Lee',ownerEmail:'morgan@stay.example',commissionBps:2000})
 await h.cmd('ledger.configure',{propertyId:home.id,legalEntity:'Pine Ridge Rentals LLC'})
 const reservation=await h.cmd('reservation.request',{propertyId:home.id,channel:'direct',start:'2026-11-01',end:'2026-11-05',guestName:'Alex Rivera',kind:'stay'})
 const base={propertyId:home.id,bookingId:reservation.bookingId,effectiveDate:'2026-11-05',sourceRevision:'document-1'}
 const post=(operation,amountCents,extra={})=>h.cmd('ledger.post',{...base,operation,amountCents,sourceId:'document-'+operation,...extra})
 await post('deposit',100000);const earned=await post('earn',100000);await post('applyAdvance',100000)
 await post('tax',9000);await post('payment',9000);await post('channelFee',3000);await post('expense',10000);await post('refund',7500);await post('hold',25000);await post('releaseHold',25000);await post('commission',20000)
 await post('deposit',100000)
 await h.cmd('ledger.post',{...base,operation:'deposit',amountCents:1,sourceId:'document-deposit'},h.owner,409)
 const other=await h.cmd('property.save',{name:'Lake Loft',ownerName:'Casey',ownerEmail:'casey@stay.example',commissionBps:1000})
 await h.cmd('ledger.configure',{propertyId:other.id,legalEntity:'Lake Loft LLC'})
 await h.cmd('ledger.post',{...base,propertyId:other.id,operation:'deposit',amountCents:100,sourceId:'wrong-owner'},h.owner,409)
 await h.cmd('ledger.close',{month:'2026-11'})
 await h.cmd('ledger.post',{...base,operation:'earn',amountCents:1,sourceId:'closed'},h.owner,409)
 await h.cmd('ledger.reverse',{id:earned.id,effectiveDate:'2026-11-06'},h.owner,409)
 await h.cmd('property.save',{...home,ownerName:'New owner',ownerEmail:'new@stay.example'})
 const reversed=await h.cmd('ledger.reverse',{id:earned.id,effectiveDate:'2026-12-01'})
 assert.equal(reversed.ownerKey,earned.ownerKey);assert.equal(reversed.legalEntity,earned.legalEntity)
 assert.deepEqual(reversed.lines,earned.lines.map(l=>({...l,debitCents:l.creditCents,creditCents:l.debitCents})))
 await h.cmd('ledger.reverse',{id:earned.id,effectiveDate:'2026-12-01'},h.owner,409)
 const corrected=await post('earn',90000,{effectiveDate:'2026-12-01',sourceRevision:'document-2'})
 assert.equal(corrected.ownerKey,earned.ownerKey);assert.equal(corrected.correctionOf,earned.id)
 const ledger=(await h.state()).ledger
 for(const j of ledger.journals){assert.equal(j.lines.reduce((n,l)=>n+l.debitCents,0),j.lines.reduce((n,l)=>n+l.creditCents,0));assert.ok(j.propertyId&&j.bookingId&&j.ownerKey&&j.legalEntity&&j.sourceId&&j.sourceRevision&&j.actorId&&j.postedAt)}
 const csv=await h.send('/api/cabin/ledger.csv',undefined,h.owner);assert.equal(csv.status,200);assert.ok(csv.text.includes(earned.id)&&csv.text.includes(reversed.id))
 const cleaner=await h.person('Taylor');await h.cmd('ledger.post',{...base,operation:'deposit',amountCents:1,sourceId:'unauthorized'},cleaner.cookie,403)
 assert.equal((await h.send('/api/cabin/ledger.csv',undefined,cleaner.cookie)).status,403)
 assert.deepEqual((await h.state(cleaner.cookie)).ledger.journals,[])
 assert.equal((await h.send('/app/ledger',undefined,h.owner)).status,200)
}))

test('a matched channel receipt posts its actual net cash and owner fee once',()=>run(async h=>{
 const home=await h.cmd('property.save',{name:'Cedar Creek Lodge',ownerName:'Morgan',ownerEmail:'morgan@stay.example',commissionBps:2000})
 await h.cmd('ledger.configure',{propertyId:home.id,legalEntity:'Cedar Creek Rentals LLC'})
 const d=await h.cmd('calendar.prepare',{propertyId:home.id,channel:'airbnb',calendar:'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:HM123ABC\r\nDTSTART;VALUE=DATE:20261001\r\nDTEND;VALUE=DATE:20261005\r\nSUMMARY:Reserved\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'})
 await h.cmd('calendar.approve',{id:d.id,revision:d.revision})
 const csv='Date,Type,Confirmation code,Start date,Nights,Currency,Gross earnings,Host service fee,Amount,Payout ID\n10/06/2026,Reservation,HM123ABC,10/01/2026,4,USD,1000.00,30.00,970.00,AB-PAYOUT-1\n'
 const imported=await h.cmd('payout.import',{propertyId:home.id,source:'airbnb',csv})
 await h.cmd('payout.import',{propertyId:home.id,source:'airbnb',csv})
 const rows=(await h.state()).ledger.journals;assert.equal(rows.length,1);assert.equal(rows[0].sourceId,imported.imported[0].id)
 assert.equal(rows[0].lines.filter(l=>l.account==='cash').reduce((n,l)=>n+l.debitCents-l.creditCents,0),97000)
 assert.equal(rows[0].lines.filter(l=>l.account==='ownerLiability').reduce((n,l)=>n+l.creditCents-l.debitCents,0),97000)
}))


test('trust accounts reconcile bank, ledger and owner controls and reserve only the approved owner’s funds without executing transfers',{timeout:120000},async()=>{
 const {bankingJourney}=await import('./banking-support.mjs');await bankingJourney()
})

test('FIN-002: one bank deposit clears two stays and a refund in a reviewed provider payout batch', {timeout:120000},()=>run(async h=>{
 const home=await h.cmd('property.save',{name:'Payout Ridge',ownerName:'Morgan',ownerEmail:'morgan@stay.example',commissionBps:0})
 await h.cmd('ledger.configure',{propertyId:home.id,legalEntity:'Payout Ridge LLC'})
 const calendar=await h.cmd('calendar.prepare',{propertyId:home.id,channel:'airbnb',calendar:[
  'BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:HM111ABC','DTSTART;VALUE=DATE:20261001','DTEND;VALUE=DATE:20261005','SUMMARY:Reserved','END:VEVENT',
  'BEGIN:VEVENT','UID:HM222DEF','DTSTART;VALUE=DATE:20261007','DTEND;VALUE=DATE:20261010','SUMMARY:Reserved','END:VEVENT','END:VCALENDAR',''
 ].join('\r\n')})
 await h.cmd('calendar.approve',{id:calendar.id,revision:calendar.revision})
 const imported=await h.cmd('payout.import',{propertyId:home.id,source:'airbnb',csv:[
  'Date,Type,Confirmation code,Currency,Gross earnings,Host service fee,Amount,Payout ID,Transaction ID',
  '10/11/2026,Reservation,HM111ABC,USD,1000.00,30.00,970.00,AB-BATCH-1,batch-line-1',
  '10/11/2026,Reservation,HM222DEF,USD,500.00,15.00,485.00,AB-BATCH-1,batch-line-2',
  '10/11/2026,Refund,HM111ABC,USD,-200.00,-6.00,-194.00,AB-BATCH-1,batch-line-3',
  '10/12/2026,Reservation,HM222DEF,USD,1300.00,38.99,1261.01,AB-BATCH-2,batch-line-4'
 ].join('\n')})
 assert.equal(imported.matched,4)
 const [stayOne,stayTwo,refund,otherBatch]=imported.imported
 assert.equal(stayOne.bookingId,refund.bookingId)
 assert.notEqual(stayOne.bookingId,stayTwo.bookingId)
 const before=(await h.state()).ledger.journals
 const journalId=payout=>before.find(j=>j.sourceId===payout.id).id
 const batchJournals=[stayOne,stayTwo,refund].map(journalId).sort()
 const account=await h.cmd('bank.account.create',{propertyId:home.id,label:'Trust',institution:'Test Bank',lastFour:'9371',purpose:'trust',confirm:'yes'})
 for(const j of before)await h.cmd('bank.assign',{id:account.id,journalId:j.id,evidence:'Synthetic provider payout record'})

 const statement=await h.cmd('bank.statement.import',{id:account.id,reference:'October batch receipt',from:'2026-10-01',until:'2026-10-31',opening:'0',closing:'1261.00',
  evidence:'Synthetic bank deposit',confirm:'yes',csv:'Transaction ID,Date,Amount,Reference\ndeposit-1,2026-10-13,1261.00,Airbnb deposit\n'})
 const accountant=await h.cmd('member.save',{name:'Batch Accountant',email:'batch@stay.example',role:'accountant',active:true,propertyIds:[home.id],actions:['finance:read','bank.match','bank.reconcile']})
 await h.cmd('member.invite',{id:accountant.id})
 const cookie=await h.signIn(accountant.email)
 const page=await h.send('/app/ledger',undefined,cookie)
 assert.equal(page.status,200)
 assert.match(page.text,/Preview payout batch match/)
 const selection={id:statement.id,transactionId:'deposit-1',batchPayoutId:stayOne.id}
 const preview=async input=>h.cmd('bank.match',{...input,preview:'yes'},cookie)
 const approve=async (input,review,status=200)=>h.cmd('bank.match',{...input,baseline:review.baseline,confirm:'yes'},cookie,status)
 const nativeForm=async input=>{
  const response=await h.mf.dispatchFetch(h.origin+'/app/action?name=bank.match&returnTo=%2Fapp%2Fledger',{method:'POST',headers:{cookie,origin:h.origin},body:new URLSearchParams(input)})
  assert.equal(response.status,200)
  return response.text()
 }
 const wrong={...selection,batchPayoutId:otherBatch.id},mismatch=await preview(wrong)
 assert.equal(mismatch.differenceCents,-1)
 const mismatchPage=await nativeForm({...wrong,preview:'yes'})
 assert.match(mismatchPage,/Difference \(bank minus payout\)<\/dt><dd>-\$0\.01/)
 assert.doesNotMatch(mismatchPage,/Approve payout batch match/)
 assert.match((await approve(wrong,mismatch,409)).error,/exactly match the payout batch total/)
 await h.cmd('bank.reconcile',{id:statement.id,confirm:'yes',evidence:'Still unmatched'},cookie,409)

 const review=await preview(selection)
 assert.equal(review.bankCents,126100)
 assert.equal(review.totalCents,126100)
 assert.equal(review.differenceCents,0)
 assert.deepEqual(review.issues,[])
 assert.deepEqual(review.rows.map(r=>r.amountCents).sort((a,b)=>a-b),[-19400,48500,97000])
 const reviewedPage=await nativeForm({...selection,preview:'yes'})
 assert.match(reviewedPage,/Payout batch total<\/dt><dd>\$1,261\.00/)
 assert.match(reviewedPage,/Approve payout batch match/)
 assert.deepEqual((await h.state()).trustBank.matches,[])
 await approve(selection,{baseline:'stale'},409)
 assert.match(await nativeForm({...selection,baseline:review.baseline,confirm:'yes'}),/Matched payout batch · Airbnb · AB-BATCH-1/)
 const match=await approve(selection,review)
 assert.deepEqual(match.journalIds.slice().sort(),batchJournals)
 const reconciled=await h.cmd('bank.reconcile',{id:statement.id,confirm:'yes',evidence:'Reviewed deposit and settlement'},cookie)
 assert.deepEqual(reconciled.control.unmatchedTransactionIds,[])
 assert.deepEqual(reconciled.control.outstandingJournalIds,[journalId(otherBatch)])
 assert.equal(reconciled.control.differenceCents,0)

 await h.restart()
 const next=await h.cmd('bank.statement.import',{id:account.id,reference:'November receipts',from:'2026-11-01',until:'2026-11-30',opening:'1261.00',closing:'3492.00',
  evidence:'Synthetic separate receipts',confirm:'yes',csv:'Transaction ID,Date,Amount,Reference\ndeposit-2,2026-11-02,1261.00,Other deposit\ndeposit-3,2026-11-03,970.00,Other receipt\n'})
 const reused={...selection,id:next.id,transactionId:'deposit-2'},reusedReview=await preview(reused)
 assert.equal(reusedReview.differenceCents,0)
 assert.match((await approve(reused,reusedReview,409)).error,/journal already matched/)
 await h.cmd('bank.match',{id:next.id,transactionId:'deposit-3',journalId:journalId(stayOne)},cookie,409)
 const otherHome=await h.cmd('property.save',{name:'Outside the accountant’s grant',ownerName:'Cameron',ownerEmail:'cameron@stay.example',commissionBps:0})
 const outside=await h.cmd('payout.import',{propertyId:otherHome.id,source:'airbnb',csv:[
  'Date,Type,Confirmation code,Currency,Gross earnings,Host service fee,Amount,Payout ID',
  '10/11/2026,Reservation,HM333GHI,USD,1300.00,39.00,1261.00,AB-OTHER-HOME'
 ].join('\n')})
 await h.cmd('bank.match',{...reused,batchPayoutId:outside.imported[0].id,preview:'yes'},cookie,404)
 assert.doesNotMatch((await h.send('/app/ledger',undefined,cookie)).text,/AB-OTHER-HOME/)
 const after=await h.state()
 assert.deepEqual(after.trustBank.matches.map(m=>m.id),[match.id])
 assert.deepEqual(after.ledger.journals,before,'Match, approval replay and reconciliation add no cash journals')
},{assets:true,outbound:()=>assert.fail('Bank matching must never call a payment provider')}))

test('financial exception cases pursue split-payment fee and refund sources, reject and exactly approve a linked frozen-statement correction without inventing a distribution',{timeout:120000},async()=>{
 const {exceptionJourney}=await import('./financial-exceptions-support.mjs');for(const legacy of [false,true])await exceptionJourney({legacy})
})

test('ledger transaction names reject inherited properties through the signed-in command door',()=>run(async h=>{
 const home=await h.cmd('property.save',{name:'Prototype Ridge',ownerName:'Morgan',ownerEmail:'morgan@stay.example',commissionBps:2000})
 await h.cmd('ledger.configure',{propertyId:home.id,legalEntity:'Prototype Ridge Rentals LLC'})
 const reservation=await h.cmd('reservation.request',{propertyId:home.id,channel:'direct',start:'2026-11-01',end:'2026-11-05',guestName:'Alex',kind:'stay'})
 const manager=await h.person('LedgerManager','manager')
 const input={propertyId:home.id,bookingId:reservation.bookingId,effectiveDate:'2026-11-05',amountCents:10000,sourceId:'prototype-door',sourceRevision:'document-1'}
 const send=operation=>h.send('/api/cabin/command',{name:'ledger.post',input:{...input,operation}},manager.cookie)
 const unknown=await send('unsupported-transaction')
 assert.equal(unknown.status,400,'unknown transaction is rejected')
 assert.ok(unknown.value.error==='Choose a supported ledger transaction','unknown transaction uses the existing safe error')
 for(const operation of ['constructor','__proto__','hasOwnProperty']){
  const response=await send(operation)
  assert.equal(response.status,unknown.status,operation+' is treated as an unknown transaction')
  assert.ok(response.text===unknown.text,operation+' returns only the unknown-transaction error')
  assert.ok(Object.entries(h.auth).every(([key,value])=>!response.text.includes(key)&&!response.text.includes(String(value))),operation+' response contains no binding name or value')
 }
 const registered=await send('deposit')
 assert.equal(registered.status,200,'a registered transaction still works for a signed-in manager')
 assert.ok(registered.value.result?.sourceType==='deposit'&&registered.value.result.lines?.length===2,'the registered handler posts its balanced ledger lines')
}))
