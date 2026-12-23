import test from 'node:test'
import assert from 'node:assert/strict'
import { harness,run } from './harness.mjs'
import { homeDay } from './home-calendar.mjs'
const calendar=(uid,n)=>`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;VALUE=DATE:202609${n}\r\nDTEND;VALUE=DATE:202609${String(Number(n)+2).padStart(2,'0')}\r\nSUMMARY:Reserved\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`
const csv=(id,ref,amount='100.00',fee='5.00',net='95.00',type='payment',date='2026-09-20')=>`Transaction ID,Payout ID,Reservation ID,Date,Currency,Gross amount,Fee amount,Net amount,Type\n${id},${id.startsWith('txn_')?'po_September':'BATCH-SEPT'},${ref},${date},USD,${amount},${fee},${net},${type}\n`

test('FIN-004: a direct-booking month pays each owner what is due after damage charges, refunds and card fees',async()=>{
 const sessions=new Map(),payments=new Map(),refunds=new Map(),payouts=[];let refundStatus='succeeded'
 const h=await harness({auth:{STRIPE_TEST_SECRET_KEY:'sk_test_fake'},outbound:async request=>{
  const u=new URL(request.url),p=u.pathname,id=p.split('/')[3],f=new URLSearchParams(request.method==='POST'?await request.text():'');assert.equal(u.hostname,'api.stripe.com')
  if(p==='/v1/checkout/sessions'){
   let amount=0;for(const [k,v] of f)if(k.endsWith('[unit_amount]'))amount+=Number(v)
   const pi={id:'pi_rent_'+sessions.size,status:'succeeded',amount_received:amount,amount,currency:'usd',payment_method:'pm_test'},s={id:'cs_'+sessions.size,url:'https://checkout.stripe.com/c',metadata:{stayId:f.get('metadata[stayId]')},customer:'cus_test',status:'complete',payment_status:'paid',payment_intent:pi}
   sessions.set(s.id,s);payments.set(pi.id,pi);return Response.json(s)
  }
  if(p.startsWith('/v1/checkout/sessions/'))return Response.json(sessions.get(p.split('/').at(-1)))
  if(p==='/v1/payment_intents'){const amount=Number(f.get('amount')),v={id:'pi_damage_'+payments.size,status:'requires_capture',amount,amount_received:0,amount_capturable:amount,currency:'usd',latest_charge:{payment_method_details:{card:{capture_before:Math.floor(Date.now()/1000)+6*86400}}}};payments.set(v.id,v);return Response.json(v)}
  if(p.startsWith('/v1/payment_intents/')){const v=payments.get(id);if(p.endsWith('/capture')){v.status='succeeded';v.amount_received=Number(f.get('amount_to_capture'));v.amount_capturable=0}if(p.endsWith('/cancel'))v.status='canceled';return Response.json(v)}
  if(p==='/v1/refunds'&&request.method==='POST'){const r={id:'re_'+refunds.size,payment_intent:f.get('payment_intent'),amount:Number(f.get('amount')),currency:'usd',status:refundStatus,metadata:{stayId:f.get('metadata[stayId]'),cabinRefundId:f.get('metadata[cabinRefundId]')}};refunds.set(r.id,r);return Response.json(r)}
  if(p==='/v1/refunds')return Response.json({data:[...refunds.values()].filter(r=>r.payment_intent===u.searchParams.get('payment_intent')),has_more:false})
  if(p.startsWith('/v1/refunds/'))return Response.json(refunds.get(id))
  if(p==='/v1/payouts')return Response.json({data:payouts.map(({rows,...v})=>v),has_more:false})
  if(p==='/v1/balance_transactions')return Response.json({data:payouts.find(v=>v.id===u.searchParams.get('payout')).rows,has_more:false})
  assert.fail('Unexpected provider call '+p)
 }})
 try{
  const day=n=>homeDay(n,'America/New_York'),month=day(0).slice(0,7),next=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),5)).toISOString().slice(0,7)
  const row=(type,intent,amount,fee)=>({id:'txn_'+type+intent,type,currency:'usd',amount,fee,net:amount-fee,source:{id:type+intent,payment_intent:intent}})
  const settle=async(id,date,rows)=>{payouts.push({id,status:'paid',currency:'usd',automatic:true,arrival_date:Date.parse(date+'T12:00Z')/1000,rows});await h.cmd('payout.stripe',{})}
  const home=async(name,slug,taxed={})=>{
   const p=await h.cmd('property.save',{name,ownerName:'Morgan Example',ownerEmail:slug+'@stay.example',commissionBps:2000});await h.cmd('ledger.configure',{propertyId:p.id,legalEntity:'Owner trust'})
   return h.cmd('direct.configure',{propertyId:p.id,enabled:true,slug,description:'A quiet cabin.',nightlyCents:20000,cleaningCents:0,extraGuestCents:0,includedGuests:2,maxGuests:4,minNights:1,maxNights:14,minGapNights:0,depositCents:25000,releaseHours:0,taxLabel:'',taxBps:0,countyTaxLabel:'',countyTaxBps:0,agreement:'No smoking. Quiet hours after 10 pm.',requireIdentity:false,...taxed})
  }
  const stay=async id=>(await h.state()).direct.stays.find(s=>s.id===id)
  const book=async(cfg,n,nights)=>{const r=await h.send(`/book/${cfg.slug}/checkout`,{start:day(n),end:day(n+nights),guests:2,homeRevision:cfg.revision,guestName:'Alex Example',email:'alex@stay.example',signature:'Alex Example',consent:'yes'});assert.equal(r.status,200,r.text);await h.send(`/book/stay/${r.value.token}/refresh`,{});return stay(r.value.id)}
  const refund=async(s,kind,amountCents)=>{const r=await h.cmd('direct.refund.prepare',{id:s.id,kind,...(amountCents?{amountCents}:{}),reason:'Agreed with the guest',evidence:'Guest request'});await h.cmd('direct.refund.approve',{id:s.id,refundId:r.id,revision:r.revision,confirm:'yes'});return r}
  const cancel=async s=>{const b=(await h.state()).bookings.find(b=>b.id===s.bookingId);await h.cmd('reservation.end',{id:b.id,revision:b.revision,outcome:'cancelled',reason:'Guest cancellation request'})}
  const traced=s=>assert.equal(s.lines.reduce((n,l)=>n+l.amountCents,0)-s.managementFeeCents,s.netCents,'every total comes from the statement lines')
  const statement=(cfg,m)=>h.cmd('statement.prepare',{propertyId:cfg.propertyId,month:m})
  const pine=await home('Pine Ridge','pine-ridge'),lake=await home('Lake Loft','lake-loft')

  // A damage charge settles with its stay, and a stranger's line holds up no home.
  let damaged=await book(pine,0,1)
  await h.db.prepare("UPDATE cb_direct_stays SET data=json_set(data,'$.arrivalAt',?1,'$.depositDueAt',?1) WHERE id=?2").bind(new Date(Date.now()-3600000).toISOString(),damaged.id).run()
  await h.cmd('direct.refresh',{id:damaged.id});await h.cmd('direct.checkout.complete',{id:damaged.id});await h.cmd('direct.deposit.capture',{id:damaged.id,amountCents:5000,reason:'Broken lamp',evidence:'photo:lamp'});damaged=await stay(damaged.id)
  const gone=await book(lake,10,2),waiting=await book(lake,30,1)
  await settle('po_first',day(0),[row('charge',damaged.paymentId,20000,610),row('charge',damaged.deposit.id,5000,175),row('charge',gone.paymentId,40000,1190),row('charge',waiting.paymentId,20000,610),row('charge','pi_stranger',1234,66)])
  let state=await h.state();assert.deepEqual(state.payouts.filter(p=>p.match!=='matched').map(p=>p.paymentId),['pi_stranger'])
  assert.equal(state.payouts.find(p=>p.paymentId===damaged.deposit.id).bookingId,damaged.bookingId)
  assert.equal((await h.cmd('statement.close.prepare',{propertyId:pine.propertyId,month})).netCents,24215)
  let s=await statement(pine,month);traced(s);assert.equal(s.managementFeeCents,4000,'no commission on damage money');assert.equal(s.netCents,20215)

  // A confirmed refund is deducted before its payout arrives, a pending one is only named.
  await cancel(gone);await refund(gone,'settlement');refundStatus='pending';await cancel(waiting);await refund(waiting,'settlement');refundStatus='succeeded'
  s=await statement(lake,month);traced(s);assert.equal(s.refundCents,-40000);assert.equal(s.netCents,20000-1800-4000);assert.equal(s.uncertain.length,1);assert.equal(s.uncertain[0].amountCents,20000)
  await h.cmd('statement.approve',{id:s.id,revision:s.revision})
  const csv=async()=>(await h.send(`/api/cabin/statements/${s.id}.csv`,undefined,h.owner)).text,sent=await csv();assert.match(sent,/Not certain yet/)
  await settle('po_next',next+'-05',[row('refund',gone.paymentId,-40000,0)])
  const repeat=await statement(lake,next);traced(repeat);assert.equal(repeat.netCents,0,'the refund is not deducted twice');assert.match(repeat.lines.find(l=>l.category==='refund').description,/already deducted/)
  assert.equal(await csv(),sent,'a sent statement never changes')

  // The manager's choice applies to later stays and the statement says who pays.
  const property=(await h.state()).properties.find(p=>p.id===pine.propertyId)
  await h.cmd('property.terms',{propertyId:pine.propertyId,propertyRevision:property.revision,effectiveFrom:day(0),ownerName:property.ownerName,ownerEmail:property.ownerEmail,commissionBps:2000,terms:'The manager pays card fees.',cardFee:'manager'})
  const later=await book(pine,20,1);await settle('po_later',next+'-06',[row('charge',later.paymentId,20000,610)])
  s=await statement(pine,next);traced(s);assert.equal(s.channelFeeCents,0);assert.equal(s.managerFeeCents,610);assert.equal(s.netCents,16000);await h.cmd('statement.approve',{id:s.id,revision:s.revision});assert.match(await csv(),/paid by the manager/)

  // A goodwill refund leaves the signed agreement and the waiting arrival message as they are.
  await h.cmd('inbox.schedule',{checkinEnabled:true,checkinHours:48,checkoutEnabled:false,reviewEnabled:false})
  const agreed=async()=>{const v=await h.state();return {documents:v.rentalAgreements.find(a=>a.bookingId===later.bookingId)?.documents,arrival:v.messages.filter(m=>m.bookingId===later.bookingId&&m.source==='scheduled'),scheduled:v.scheduled.filter(m=>m.bookingId===later.bookingId)}}
  const before=await agreed(),plan=await refund(later,'rent',2500);assert.equal(before.documents.length,1);assert.match(plan.effects.join(' '),/The stay goes on/)
  assert.deepEqual(await agreed(),before);assert.equal((await h.state()).bookings.find(b=>b.id===later.bookingId).lifecycle.price.totalCents,17500)

  // Lodging tax is owed to the tax office: 812.00 of rent with 73.08 tax, of which 100.00 and 9.00 go back.
  const fern=await home('Fern Hut','fern-hut',{nightlyCents:40600,taxLabel:'State lodging tax',taxBps:900}),taxedStay=await book(fern,10,2)
  await refund(taxedStay,'rent',10000);await settle('po_tax',day(0),[row('charge',taxedStay.paymentId,88508,2597)])
  s=await statement(fern,month);traced(s);assert.equal(s.grossCents,88508);assert.equal(s.taxCents,7308-900);assert.equal(s.managementFeeCents,14240,'commission on 712.00 of rent, never on tax');assert.equal(s.netCents,71200-14240-2597)
  await h.cmd('statement.approve',{id:s.id,revision:s.revision})
  const books={id:s.id,revision:s.revision,clearingName:'Payout clearing',ownerName:'Owner funds',managementName:'Management income'};assert.match((await h.cmd('books.export.prepare',books,h.owner,400)).error,/taxName/)
  const journal=(await h.cmd('books.export.prepare',{...books,taxName:'Lodging tax'})).lines,credited=name=>journal.filter(l=>l.accountName===name).reduce((n,l)=>n+l.creditCents-l.debitCents,0)
  assert.equal(credited('Lodging tax'),6408);assert.equal(credited('Owner funds'),s.netCents)

  // An earlier version counted the tax as owner money. What was sent stays; the manager chooses the correction, once.
  const saved=JSON.parse((await h.db.prepare('SELECT data FROM cb_records WHERE id=?').bind(s.id).first()).data);for(const key of ['taxCents','taxNotes'])delete saved[key]
  Object.assign(saved,{lines:saved.lines.filter(l=>l.category!=='tax'),managementFeeCents:15522,netCents:59489});await h.db.prepare('UPDATE cb_records SET data=? WHERE id=?').bind(JSON.stringify(saved),s.id).run()
  const early=await csv(),counted=async()=>(await h.state()).statements.find(r=>r.id===saved.id).countedTax;assert.equal((await counted()).status,'open');assert.match((await counted()).text,/USD 64\.08 of lodging tax/)
  await settle('po_tax_refund',next+'-07',[row('refund',taxedStay.paymentId,-10900,0)])
  let fixed=await statement(fern,next);traced(fixed);assert.equal(fixed.netCents,0,'nothing is corrected unasked');assert.match(fixed.taxNotes.join(' '),/Not corrected here/)
  fixed=await h.cmd('statement.prepare',{propertyId:fern.propertyId,month:next,correctTax:'yes'});traced(fixed);assert.equal(saved.netCents+fixed.netCents,71200-14240-2597,'both statements together give the owner the right total')
  await h.cmd('statement.approve',{id:fixed.id,revision:fixed.revision});assert.equal((await counted()).status,'corrected');assert.equal(await csv(),early,'the sent statement keeps its bytes')

  // A telephone stay paid in two parts and closed from the ledger: the tax agreed between them still totals 100.00.
  const cove=await h.cmd('property.save',{name:'Cove House',ownerName:'Ada Reed',ownerEmail:'ada@stay.example',commissionBps:2000});await h.cmd('ledger.configure',{propertyId:cove.id,legalEntity:'Owner trust'})
  const phoned=await h.cmd('reservation.create',{propertyId:cove.id,channel:'direct',method:'phone',sourceId:'PHONE1',guestName:'Avery Cole',guestEmail:'avery@stay.example',start:day(5),end:day(7),rentCents:100000,feesCents:0,taxCents:0,policyName:'Flexible',retainedBps:0,noShowBps:0})
  const receive=(id,amount,date=day(0))=>h.cmd('payout.import',{propertyId:cove.id,source:'stripe',evidenceReference:'Reviewed settlement',csv:`Transaction ID,Payout ID,Reservation ID,Date,Currency,Gross amount,Fee amount,Net amount,Type\ntxn_${id},po_${id},PHONE1,${date},USD,${amount},0.00,${amount},${amount<0?'refund':'payment'}\n`})
  await receive('one','500.00');await h.cmd('reservation.amend',{id:phoned.id,revision:phoned.revision,start:phoned.start,end:phoned.end,guestName:'Avery Cole',rentCents:90000,feesCents:0,taxCents:10000,reason:'Tax agreed with the guest'});await receive('two','500.00')
  s=await h.cmd('statement.close.prepare',{propertyId:cove.id,month});assert.deepEqual([s.grossCents,s.taxCents,s.netCents],[100000,10000,90000])
 }finally{await h.close()}
})

test('FIN-004: ledger close refuses missing evidence, freezes all four providers, schedules once and supplements corrections',()=>run(async h=>{
 const p=await h.cmd('property.save',{name:'Lake Loft',ownerName:'Karen Reed',ownerEmail:'karen@stay.example',commissionBps:2000})
 await h.cmd('ledger.configure',{propertyId:p.id,legalEntity:'Lake Rentals trust'})
 for(const [uid,channel,n] of [['AIRBNB123','Airbnb','01'],['VRBO12345','Vrbo','05'],['BOOKING123','Booking.com','10']]){
  const d=await h.cmd('calendar.prepare',{propertyId:p.id,channel,calendar:calendar(uid,n)});await h.cmd('calendar.approve',{id:d.id,revision:d.revision})
 }
 const direct=await h.cmd('reservation.create',{propertyId:p.id,method:'manual',channel:'direct',sourceId:'DIRECT123',guestName:'Megan Ortiz',guestEmail:'megan@stay.example',start:'2026-09-15',end:'2026-09-18',rentCents:10000,policyName:'Refundable',retainedBps:0,noShowBps:0})
 const why=async(name,input)=>(await h.send('/api/cabin/command',{name,input},h.owner)),blocked=await why('statement.close.prepare',{propertyId:p.id,month:'2026-09'});assert.equal(blocked.status,409)
 assert.match(blocked.text,/Megan Ortiz, 2026-09-15 to 2026-09-18 \(direct DIRECT123\)/);assert.match((await why('statement.prepare',{propertyId:p.id,month:'2026-09'})).text,/No payout is on record for .*Megan Ortiz/)
 // One unpaid booking holds up its own home only.
 const paidHome=await h.cmd('property.save',{name:'Birch House',ownerName:'Noor Hale',ownerEmail:'noor@stay.example',commissionBps:1000});await h.cmd('ledger.configure',{propertyId:paidHome.id,legalEntity:'Birch trust'})
 const paidStay=await h.cmd('reservation.create',{propertyId:paidHome.id,method:'manual',channel:'direct',sourceId:'BIRCH1',guestName:'Ivo Lane',start:'2026-09-02',end:'2026-09-04',rentCents:10000,policyName:'Refundable',retainedBps:0,noShowBps:0})
 for(const [operation,amountCents] of [['payment',10000],['earn',10000]])await h.cmd('ledger.post',{propertyId:paidHome.id,bookingId:paidStay.id,operation,amountCents,effectiveDate:'2026-09-04',sourceId:operation+'-birch',sourceRevision:'1'})
 assert.equal((await h.cmd('statement.close.prepare',{propertyId:paidHome.id,month:'2026-09'})).netCents,10000)
 const air='Date,Type,Confirmation code,Currency,Gross earnings,Host service fee,Amount,Payout ID,Transaction ID\n2026-09-20,Reservation,AIRBNB123,USD,100.00,5.00,95.00,AIR-SEPT,AIR-TX1\n'
 await h.cmd('payout.import',{propertyId:p.id,source:'airbnb',csv:air})
 await h.cmd('payout.import',{propertyId:p.id,source:'vrbo',csv:'Date,Type,Reservation ID,Currency,Gross booking amount,Commission,Net amount,Payout ID\n2026-09-20,Reservation,VRBO12345,USD,100.00,5.00,95.00,VR-SEPT\n'})
 const booking={propertyId:p.id,source:'booking.com',evidenceReference:'Accountant reviewed Booking.com September payout report',csv:csv('BOOK-TX1','BOOKING123','50.00','2.50','47.50')+csv('BOOK-TX2','BOOKING123','50.00','2.50','47.50').split('\n').slice(1).join('\n')}
 await h.cmd('payout.import',{...booking,csv:csv('BOOK-TX1','BOOKING123','100.00','5.00','94.00')},h.owner,400)
 await h.cmd('payout.import',booking);assert.equal((await h.cmd('payout.import',booking)).imported.length,0)
 await h.cmd('payout.import',{...booking,csv:booking.csv.replace('50.00','51.00').replace('47.50','48.50')},h.owner,409)
 await h.cmd('statement.close.prepare',{propertyId:p.id,month:'2026-09'},h.owner,409)
 await h.cmd('payout.import',{propertyId:p.id,source:'stripe',evidenceReference:'Stripe September automatic USD settlement',csv:csv('txn_direct','DIRECT123')})
 await h.cmd('payout.import',{propertyId:p.id,source:'stripe',evidenceReference:'Stripe September refunded settlement',csv:csv('txn_refund','DIRECT123','-10.00','-0.50','-9.50','refund')})
 const ledger=async(op,amount,date='2026-09-21')=>h.cmd('ledger.post',{propertyId:p.id,bookingId:direct.id,operation:op,amountCents:amount,effectiveDate:date,sourceId:op+'-evidence',sourceRevision:'1'})
 await ledger('earn',2500,'2026-08-31')
 await ledger('commission',8000);await ledger('tax',1000);await ledger('expense',1500);await ledger('refund',2000);await ledger('distribution',5000)
 const draft=await h.cmd('statement.close.prepare',{propertyId:p.id,month:'2026-09'})
 assert.equal(draft.close.openingCents,2500);assert.equal(draft.close.receipts.length,6);assert.equal(new Set(draft.payoutIds).size,6)
 assert.equal(draft.netCents,23050);assert.equal(draft.close.distributionsCents,5000);assert.equal(draft.close.refundsCents,2950)
 const expense=await ledger('expense',1500) // exact replay doesn't change journals
 assert.equal((await h.cmd('statement.approve',{id:draft.id,revision:draft.revision})).status,'approved')
 await h.cmd('statement.approve',{id:draft.id,revision:draft.revision},h.owner,409)
 const frozen=(await h.send(`/api/cabin/statements/${draft.id}.csv`,undefined,h.owner)).text
 assert.ok(frozen.includes('booking.com'));assert.ok(frozen.includes('Stripe September automatic USD settlement'))
 const pdf=await h.mf.dispatchFetch(h.origin+`/api/cabin/statements/${draft.id}.pdf`,{headers:{cookie:h.owner}});assert.equal(pdf.status,200);const before=Buffer.from(await pdf.arrayBuffer())
 if(process.env.CABIN_PDF_PROOF)await (await import('node:fs/promises')).writeFile(process.env.CABIN_PDF_PROOF,before)
 await h.cmd('ledger.reverse',{id:expense.id,effectiveDate:'2026-10-01'})
 await h.cmd('property.save',{...p,ownerEmail:'sam@stay.example'})
 const correction=await h.cmd('statement.close.prepare',{propertyId:p.id,month:'2026-10',statementOwnerEmail:'karen@stay.example'})
 assert.equal(correction.close.openingCents,23050);assert.equal(correction.netCents,24550);assert.deepEqual(correction.close.adjustsStatementIds,[draft.id])
 await h.cmd('statement.approve',{id:correction.id,revision:correction.revision})
 await h.send('/owners/signin',{email:'karen@stay.example'})
 const mails=(await h.db.prepare('SELECT message FROM rer_mail_development_outbox ORDER BY sequence DESC').all()).results.map(r=>JSON.parse(r.message))
 const login=mails.find(m=>m.to.includes('karen@stay.example')&&m.text.includes('/owners/confirm?'))
 const token=new URL(login.text.match(/http:\/\/[^\s]+\/owners\/confirm\?token=[^\s]+/)[0]).searchParams.get('token')
 const owner=(await h.send('/owners/confirm',{token})).cookie
 const portal=await h.send('/owners?statement='+correction.id,undefined,owner);assert.ok(portal.text.includes(`/owners/statements/${correction.id}.pdf`))
 assert.equal((await h.send(`/owners/statements/${correction.id}.pdf`,undefined,owner)).status,200)
 assert.equal((await h.send(`/owners/statements/${draft.id}.pdf`,undefined,owner)).status,404) // a new grant covers only its exact statement
 const after=await h.mf.dispatchFetch(h.origin+`/api/cabin/statements/${draft.id}.pdf`,{headers:{cookie:h.owner}})
 assert.deepEqual(Buffer.from(await after.arrayBuffer()),before);assert.equal((await h.send(`/api/cabin/statements/${draft.id}.csv`,undefined,h.owner)).text,frozen)
 await h.cmd('ledger.post',{propertyId:p.id,bookingId:direct.id,operation:'refund',amountCents:100,effectiveDate:'2026-10-02',sourceId:'later-refund-evidence',sourceRevision:'1'})
 await h.cmd('statement.close.prepare',{propertyId:p.id,month:'2026-10',statementOwnerEmail:'karen@stay.example'},h.owner,409)
 const supplement=await h.cmd('statement.close.prepare',{propertyId:p.id,month:'2026-10',statementOwnerEmail:'karen@stay.example',adjustmentOf:correction.id})
 assert.equal(supplement.close.openingCents,24550);assert.equal(supplement.close.movementCents,-100);assert.equal(supplement.netCents,24450);assert.equal(supplement.close.journals.length,1)
 await h.cmd('statement.approve',{id:supplement.id,revision:supplement.revision})
 // Native schedule requires current owner authority; review policy never silently releases a draft.
 const scheduledHome=await h.cmd('property.save',{name:'Pine Ridge Cabin',ownerName:'Alex Carter',ownerEmail:'alex@stay.example',commissionBps:0})
 await h.cmd('ledger.configure',{propertyId:scheduledHome.id,legalEntity:'Pine trust'})
 const future=await h.cmd('reservation.create',{propertyId:scheduledHome.id,method:'phone',sourceId:'PHONE-APRIL',guestName:'Avery Brooks',start:'2027-04-01',end:'2027-04-05',rentCents:10000,policyName:'Refundable'})
 await h.cmd('ledger.post',{propertyId:scheduledHome.id,bookingId:future.id,operation:'earn',amountCents:10000,effectiveDate:'2026-08-10',sourceId:'recognized-income-evidence',sourceRevision:'1'})
 await h.cmd('statement.schedule',{propertyId:scheduledHome.id,nextMonth:'2026-08',day:1,time:'00:00',policy:'release',enabled:true})
 const auto=(await h.state()).statements.find(s=>s.propertyId===scheduledHome.id&&s.month==='2026-08');assert.equal(auto.status,'approved');assert.equal((await h.state()).deliveries.filter(d=>d.statementId===auto.id).length,1)
 const schedule=await h.cmd('statement.schedule',{propertyId:p.id,statementOwnerEmail:'karen@stay.example',nextMonth:'2026-08',day:1,time:'00:00',policy:'review',enabled:true})
 let state=await h.state();assert.equal(state.statementSchedules.find(s=>s.id===p.id).nextMonth,'2026-09');const generated=state.statements.find(s=>s.propertyId===p.id&&s.month==='2026-08');assert.equal(generated.status,'draft')
 await h.mf.getWorker().then(w=>w.scheduled());state=await h.state();assert.equal(state.statements.filter(s=>s.propertyId===p.id&&s.month==='2026-08').length,1);assert.ok(state.statementSchedules.find(s=>s.id===p.id).error)
 assert.equal((await h.send('/app/statements',undefined,h.owner)).status,200)
}))
