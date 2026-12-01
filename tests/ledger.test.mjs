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

test('AGENT-002: a recorded late refund adjusts both frozen owner shares in the next open statement period once',{timeout:120000},()=>run(async h=>{
 const {allocatedExceptionFixture}=await import('./allocated-exceptions-support.mjs')
 const {home,terms,booking,allocation,row}=await allocatedExceptionFixture(h,'Review a late partial rent refund')
 const owners=['synthetic-cabin-101@stay.example','synthetic-cabin-102@stay.example']
 const prepare=(email,month)=>h.cmd('statement.close.prepare',{propertyId:home.id,month,statementOwnerEmail:email})
 const approve=s=>h.cmd('statement.approve',{id:s.id,revision:s.revision})
 const download=async(id,ext)=>{
  const r=await h.mf.dispatchFetch(h.origin+'/api/cabin/statements/'+id+'.'+ext,{headers:{cookie:h.owner}})
  assert.equal(r.status,200)
  return Buffer.from(await r.arrayBuffer())
 }
 const frozen=[]
 for(const email of owners){
  const draft=await prepare(email,'2026-10'),s=await approve(draft)
  frozen.push({statement:s,csv:await download(s.id,'csv'),pdf:await download(s.id,'pdf')})
 }
 const manager=await h.person('RefundManager','manager')
 await h.cmd('property.terms',{propertyId:home.id,propertyRevision:home.revision,effectiveFrom:'2026-11-01',ownerName:terms.ownerName,ownerEmail:terms.ownerEmail,commissionBps:5000,terms:'Later contract split',allocation:{...terms.allocation,owners:terms.allocation.owners.map((o,i)=>({...o,bps:i===0?1000:9000}))}})
 await h.cmd('ledger.close',{month:'2026-10'})
 const original=(await h.state()).ledger.journals
 const csv='Date,Type,Confirmation code,Currency,Gross earnings,Host service fee,Amount,Payout ID,Transaction ID\n2026-11-04,Refund,synthetic-cabin-101,USD,-123.47,-3.47,-120.00,late-payout,late-refund\n'
 const importRefund=()=>h.cmd('payout.import',{propertyId:home.id,source:'airbnb',csv})
 const refund=(await importRefund()).imported[0]
 assert.equal(refund.bookingId,booking.id)
 const current=async()=>(await h.state()).financialExceptions.find(r=>r.id===row.id)
 const proposalInput=async()=>{const state=await current();return {id:row.id,revision:state.revision,baseline:state.evidence.digest,payoutId:refund.id,evidence:'Provider refund record late-refund',why:'Partial refund of rent with returned channel fee',rentOnly:'yes'}}
 const propose=async()=>{
  const url=h.origin+'/app/action?name=financeCase.proposeRefund&returnTo=%2Fapp%2Fledger'
  const response=await h.mf.dispatchFetch(url,{method:'POST',headers:{origin:h.origin,cookie:h.owner,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(await proposalInput()).toString()})
  assert.equal(response.status,200)
  assert.match(await response.text(),/Financial case updated/)
  return (await current()).proposals.at(-1)
 }
 const decision=async proposal=>({id:row.id,revision:(await current()).revision,proposalId:proposal.id,confirm:'yes',reason:'Compared the refund and the frozen ownership agreement'})
 let page=await h.send('/app/ledger',undefined,h.owner)
 assert.equal(page.status,200)
 assert.match(page.text,/Review a recorded refund/)
 await h.cmd('statement.close.prepare',{propertyId:home.id,month:'2026-11',statementOwnerEmail:owners[0]},h.owner,409)
 await h.cmd('financeCase.proposeRefund',{...await proposalInput(),rentOnly:''},h.owner,400)
 let proposal=await propose()
 assert.equal(proposal.effectiveDate,'2026-11-04')
 await h.cmd('financeCase.approve',await decision(proposal),manager.cookie,403)
 assert.deepEqual((await h.state()).ledger.journals,original)
 await h.cmd('ledger.close',{month:'2026-11'})
 await h.cmd('financeCase.approve',await decision(proposal),h.owner,409)
 await h.cmd('financeCase.reject',await decision(proposal))
 assert.deepEqual((await h.state()).ledger.journals,original)
 proposal=await propose()
 assert.equal(proposal.effectiveDate,'2026-12-01')
 assert.equal(proposal.refund.agreementId,terms.id)
 assert.deepEqual(proposal.refund.parts.map(p=>[p.ownerEmail,p.shareBps,p.grossCents,p.channelFeeCents,p.managementFeeCents,p.reserveCents,p.payableCents]),[
  [owners[0],6000,-7409,-208,-1440,-576,-5185],
  [owners[1],4000,-4938,-139,-960,-384,-3455]
 ])
 page=await h.send('/app/ledger',undefined,h.owner)
 assert.match(page.text,/Exact owner refund adjustments/)
 assert.match(page.text,/Cedar Owner[^<]*\$51\.85/)
 assert.match(page.text,/Pine Owner[^<]*\$34\.55/)

 await h.restart()
 const input=await decision(proposal)
 const responses=await Promise.all([1,2].map(()=>h.send('/api/cabin/command',{name:'financeCase.approve',input},h.owner)))
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409],responses.map(r=>r.text).join('\n'))
 const after=await h.state(),posted=after.ledger.journals.filter(j=>!original.some(o=>o.id===j.id))
 assert.deepEqual(after.financialAllocations.find(a=>a.id===allocation.id),allocation)
 assert.equal(posted.length,4)
 assert.ok(posted.every(j=>j.effectiveDate==='2026-12-01'&&j.sourceId===refund.id&&j.bookingId===booking.id&&j.propertyId===home.id))
 const net=(account,journals=posted)=>journals.flatMap(j=>j.lines).filter(l=>l.account===account).reduce((n,l)=>n+l.creditCents-l.debitCents,0)
 assert.deepEqual(['cash','ownerLiability','managerRevenue','ownerReserves','taxes','allocationClearing'].map(a=>net(a)),[12000,-8640,-2400,-960,0,0])
 for(const j of posted)assert.equal(j.lines.reduce((n,l)=>n+l.debitCents-l.creditCents,0),0)
 const replay=await importRefund()
 assert.deepEqual(replay.duplicates,[refund.id])
 await h.cmd('financeCase.proposeRefund',await proposalInput(),h.owner,409)
 assert.deepEqual((await h.state()).ledger.journals,after.ledger.journals)
 for(const [i,delta] of [-5185,-3455].entries()){
  const {statement,csv,pdf}=frozen[i]
  assert.deepEqual(await download(statement.id,'csv'),csv)
  assert.deepEqual(await download(statement.id,'pdf'),pdf)
  const close=await prepare(owners[i],'2026-12')
  assert.equal(close.close.openingCents,statement.netCents)
  assert.equal(close.close.movementCents,delta)
  assert.equal(close.close.refundsCents,-delta)
  assert.equal(close.netCents,statement.netCents+delta)
  assert.deepEqual(close.close.adjustsStatementIds,[statement.id])
  const receipt=close.close.receipts.find(r=>r.id===refund.id)
  assert.deepEqual([receipt.grossCents,receipt.feeCents,receipt.netCents],i===0?[-7409,-208,-7201]:[-4938,-139,-4799])
  await approve(close)
 }
 for(const basis of ['cash','accrual']){
  const report=(await h.send('/api/cabin/reports.json?'+new URLSearchParams({property:home.id,from:'2026-10-01',until:'2027-01-01',basis}),undefined,h.owner)).value
  assert.equal(report.totals.grossCents,120001)
  assert.equal(report.totals.refundsCents,12347)
  assert.equal(report.totals.feesCents,2653)
  assert.equal(report.totals.cashMovementCents,105001)
 }
},{assets:true,now:'2026-10-15T12:00:00Z',outbound:()=>assert.fail('Recorded refund must perform no outbound action')}))
