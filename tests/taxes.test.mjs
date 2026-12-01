import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {run} from './harness.mjs'

test('FIN-009: year-end workpapers reconcile paid evidence, freeze exact reviews and restrict payee access',()=>run(async h=>{
 const page='/app/workpapers?year=2026',prefix='tax.workpaper.'
 const cleaner=await h.person('WorkpaperCleaner')
 const home=await h.cmd('property.save',{name:'Workpaper Cabin',ownerName:'Synthetic Owner Payee',ownerEmail:'workpaper-owner@stay.example',commissionBps:2000})
 const legalEntity='Cabin Workpaper LLC'
 await h.cmd('ledger.configure',{propertyId:home.id,legalEntity})
 const stay=await h.cmd('reservation.request',{propertyId:home.id,channel:'direct',start:'2026-12-25',end:'2026-12-27',guestName:'Synthetic Stay'})
 const post=(sourceId,amountCents,effectiveDate,operation='distribution')=>h.cmd('ledger.post',{
  propertyId:home.id,bookingId:stay.bookingId,sourceRevision:'statement-1',sourceId,amountCents,effectiveDate,operation,
 })
 const ownerPayment=await post('OWNER-BANK-1',127500,'2026-12-26')
 const mistaken=await post('OWNER-BANK-VOID',2500,'2026-12-27')
 const reversal=await h.cmd('ledger.reverse',{id:mistaken.id,effectiveDate:'2026-12-28'})
 await post('NEXT-YEAR-BANK',20000,'2027-01-01')
 await post('OTHER-CASH-POSTING',10000,'2026-12-26','payment')
 await h.cmd('property.save',{...home,ownerName:'Successor Owner',ownerEmail:'successor@stay.example'})

 // Approval creates a real owner expense. There is no evidence of contractor payment.
 let task=await h.cmd('task.raise',{propertyId:home.id,title:'Unpaid repair',assigneeId:cleaner.id})
 const act=async(name,input={},cookie=h.owner)=>{task=await h.cmd(name,{id:task.id,revision:task.revision,...input},cookie)}
 const photos=[{photo:(await readFile('tests/fixtures/checklist.png')).toString('base64'),mimeType:'image/png'}]
 await act('work.accept',{},cleaner.cookie)
 await act('work.quote',{description:'Synthetic repair quote',amountCents:49000,photos},cleaner.cookie)
 await act('work.approveQuote',{approveOverLimit:true})
 await act('work.invoice',{reference:'UNPAID-INVOICE-4',amountCents:49000,photos},cleaner.cookie)
 await act('work.approveInvoice',{approveOverLimit:true})
 assert.ok(task.work.invoice.approved)
 assert.ok((await h.state()).workExpenses.some(e=>e.taskId===task.id&&e.amountCents===49000))

 const actions=['tax.workpaper.read','tax.workpaper.payment','tax.workpaper.review','tax.workpaper.freeze']
 const accountant=async (label,propertyIds,granted=actions)=>{
  const member=await h.cmd('member.save',{name:label,email:label+'@stay.example',pmsRole:'accountant',active:true,propertyIds,actions:granted})
  await h.cmd('member.invite',{id:member.id})
  return {...member,cookie:await h.signIn(member.email)}
 }
 const company=await accountant('company-accountant',['*']),limited=await accountant('limited-accountant',[home.id])
 const readOnly=await accountant('view-accountant',['*'],['tax.workpaper.read'])
 const legacy=await h.person('LegacyManager','manager')
 const get=(path=page,cookie=company.cookie)=>h.send(path,undefined,cookie)
 const command=(name,input,status=200,cookie=company.cookie)=>h.cmd(prefix+name,input,cookie,status)
 const formPost=async (name,input,cookie=company.cookie)=>{
  const response=await fetch(h.origin+'/app/action?name='+prefix+name+'&returnTo='+encodeURIComponent(page),{
   method:'POST',headers:{origin:h.origin,cookie},body:new URLSearchParams(input),redirect:'manual',
  })
  return {status:response.status,location:response.headers.get('location'),text:await response.text()}
 }
 const payment={legalEntity,payeeName:'Private Synthetic Contractor',payeeReference:'VENDOR-42',
  reference:'CONTRACTOR-BANK-2',paidOn:'2026-12-22',amount:'650.25',confirm:'yes'}
 await command('payment',{...payment,confirm:''},400)
 const invalid=await formPost('payment',{...payment,amount:'650.255'})
 assert.match(invalid.text,/role="alert"/)
 assert.match(invalid.text,/name="amount" type="text" value="650\.255"/)
 assert.match(invalid.text,/name="payeeName" type="text" value="Private Synthetic Contractor"/)
 const posted=await formPost('payment',payment)
 assert.equal(posted.status,303,posted.text)
 assert.equal(posted.location,page)
 const contractor=await command('payment',payment) // A retry returns the original record.
 await command('payment',{...payment,amount:'650.26'},409)
 const excluded=await command('payment',{...payment,reference:'CONTRACTOR-BANK-3',amount:'80.00'})
 const reviewPage=await get()
 assert.equal(reviewPage.status,200,reviewPage.text)
 assert.match(reviewPage.text,/Synthetic Owner Payee/)
 assert.match(reviewPage.text,/Private Synthetic Contractor/)
 assert.match(reviewPage.text,/5 to review/)
 assert.doesNotMatch(reviewPage.text,/UNPAID-INVOICE-4|NEXT-YEAR-BANK|OTHER-CASH-POSTING|Freeze accountant CSV/)
 const review=(id,classification,extra={},status=200)=>command('review',{
  year:'2026',sourceId:id,classification,payeeName:'Synthetic Owner Payee',...extra,
 },status)
 for(const source of [ownerPayment,mistaken])await review(source.id,'rents')
 const reversalReview=await review(reversal.id,'rents')
 const contractorReview=await review(contractor.id,'compensation')
 await review(excluded.id,'excluded',{},400)
 const excludedReview=await review(excluded.id,'excluded',{reason:'Documented expense reimbursement'})
 assert.match((await command('freeze',{year:'2026',digest:'unavailable',confirm:'yes'},409)).error,/calendar year ends/)
 await h.restart({now:'2027-01-02T12:00:00Z'})
 const landing=await get('/app',readOnly.cookie)
 assert.equal(landing.headers.get('location'),'/app/workpapers')
 const readOnlyPage=await get(landing.headers.get('location'),readOnly.cookie)
 assert.match(readOnlyPage.text,/2026 payment review/)
 assert.doesNotMatch(readOnlyPage.text,/Record verified payment|Update review|Freeze accountant CSV/)
 await command('payment',payment,403,readOnly.cookie)

 const currentDigest=async()=> {
  const response=await get()
  assert.equal(response.status,200,response.text)
  assert.match(response.text,/Reportable \$1,925\.25 · Excluded \$80\.00 · 0 to review/)
  const digest=response.text.match(/name="digest" value="([a-f0-9]{64})"/)?.[1]
  assert.ok(digest,'the review page has an exact freeze token')
  return digest
 }
 const stale=await currentDigest()
 const cleanReview=(await get()).text
 assert.match(cleanReview,/option value="compensation" selected/)
 const wrong=await review(reversal.id,'excluded',{
  revision:reversalReview.revision,reason:'Misclassified reversal',
 })
 const conflict=await get()
 assert.match(conflict.text,/Reversal review differs/)
 assert.doesNotMatch(conflict.text,/Freeze accountant CSV/)
 assert.match((await command('freeze',{year:'2026',digest:stale,confirm:'yes'},409)).error,/same-year reversal/)
 await review(reversal.id,'rents',{revision:wrong.revision})
 await review(contractor.id,'compensation',{revision:contractorReview.revision})
 await review(contractor.id,'other',{revision:contractorReview.revision},409)
 await command('freeze',{year:'2026',digest:stale,confirm:'yes'},409)
 const digest=await currentDigest()
 const frozen=await formPost('freeze',{year:'2026',digest,confirm:'yes'})
 assert.equal(frozen.status,303,frozen.text)
 const frozenPage=await get(frozen.location)
 const path=frozenPage.text.match(/href="(\/api\/cabin\/workpapers\/[^"]+\.csv)"/)?.[1]
 assert.ok(path,'the frozen page links to its accountant CSV')
 const downloaded=await get(path)
 assert.equal(downloaded.status,200,downloaded.text)
 assert.match(downloaded.headers.get('content-disposition'),/attachment; filename="cabin-1099-2026-/)
 assert.equal(downloaded.headers.get('cache-control'),'no-store')
 const [columns,...lines]=downloaded.text.trimEnd().split('\r\n').map(line=>line.slice(1,-1).split('","'))
 const records=lines.map(line=>Object.fromEntries(columns.map((key,i)=>[key,line[i]])))
 const sum=(rows,col)=>rows.reduce((n,row)=>n+Number(row[col]),0)
 const owners=records.filter(row=>row['Payee type']==='owner'),vendors=records.filter(row=>row['Payee type']==='contractor')
 const cashOut=[ownerPayment,mistaken,reversal].flatMap(j=>j.lines.filter(l=>l.account==='cash'))
  .reduce((n,l)=>n+l.creditCents-l.debitCents,0)
 assert.equal(owners.length,3)
 assert.equal(sum(owners,'Reportable USD cents'),cashOut)
 assert.equal(owners.find(row=>row['Source ID']===reversal.id)['Reverses journal'],mistaken.id)
 assert.equal(vendors.length,2)
 assert.equal(vendors.find(row=>row['Evidence reference']===payment.reference)['Reportable USD cents'],'65025')
 assert.equal(vendors.find(row=>row['Evidence reference']===payment.reference)['Payment verified at'],'2026-12-28T12:00:00.000Z')
 assert.ok(vendors.find(row=>row['Evidence reference']===payment.reference)['Payment verified by'])
 assert.equal(vendors.find(row=>row['Classification']==='Excluded')['Exclusion reason'],'Documented expense reimbursement')
 assert.equal(sum(vendors,'Evidence USD cents'),73025)
 assert.equal(sum(vendors,'Reportable USD cents'),65025)
 assert.equal(sum(records,'Reportable USD cents'),192525)
 assert.doesNotMatch(downloaded.text,/UNPAID-INVOICE-4|NEXT-YEAR-BANK|OTHER-CASH-POSTING/)
 const repeat=await command('freeze',{year:'2026',digest,confirm:'yes'})
 assert.ok(path.endsWith(repeat.id+'.csv'))

 const revised=await review(excluded.id,'compensation',{revision:excludedReview.revision})
 assert.equal(revised.id,excluded.id)
 await h.restart()
 assert.equal((await get(path)).text,downloaded.text,'review edits and restart preserve the frozen bytes')
 for(const user of [cleaner,limited,legacy]){
  for(const door of [page,path]){
   const denied=await get(door,user.cookie)
   assert.equal(denied.status,403)
   assert.doesNotMatch(denied.text,/Private Synthetic Contractor|VENDOR-42|OWNER-BANK-1/)
  }
  assert.equal((await formPost('payment',payment,user.cookie)).status,403)
  await command('payment',payment,403,user.cookie)
  await command('review',{year:'2026',sourceId:contractor.id},403,user.cookie)
  await command('freeze',{year:'2026',digest,confirm:'yes'},403,user.cookie)
  const ordinary=JSON.stringify(await h.state(user.cookie))
  assert.doesNotMatch(ordinary,/Private Synthetic Contractor|VENDOR-42|CONTRACTOR-BANK-2/)
 }
 await run(async other=>{
  const pageResponse=await other.send(page,undefined,other.owner)
  assert.equal(pageResponse.status,200)
  assert.doesNotMatch(pageResponse.text,/Private Synthetic Contractor|VENDOR-42|OWNER-BANK-1/)
  assert.equal((await other.send(path,undefined,other.owner)).status,404)
 },{now:'2027-01-02T12:00:00Z'})
 assert.doesNotMatch(JSON.stringify(await h.state()),/Private Synthetic Contractor|VENDOR-42|CONTRACTOR-BANK-2/)
 assert.equal((await get(path,'')).status,401)
 await h.cmd('member.save',{...company,active:false})
 assert.equal((await get(path)).status,403)
},{now:'2026-12-28T12:00:00Z'}))

// Source corrections and tax payment journals belong to the October review fixture.
test('monthly lodging tax keeps separate levies, source-recorded channel collection, exempt/refunded tax, exact reviews and external evidence',()=>run(async h=>{
 const home=await h.cmd('property.save',{name:'Maine tax cabin',ownerName:'Tax Owner',ownerEmail:'tax-owner@stay.example',commissionBps:2000})
 const other=await h.cmd('property.save',{name:'Mountain tax cabin',ownerName:'Other Owner',ownerEmail:'other-tax@stay.example',commissionBps:2000})
 const unsupported=await h.cmd('property.save',{name:'Unconfigured home',ownerName:'Third Owner',ownerEmail:'third-tax@stay.example',commissionBps:2000})
 const configure=async(property,state,county,city,rates)=>{
  await h.cmd('ledger.configure',{propertyId:property.id,legalEntity:'Cabin trust'})
  await h.cmd('tax.profile.save',{propertyId:property.id,country:'US',state,county,city})
  const saved=[]
  for(const [i,level] of ['state','county','city'].entries()){
   const jurisdiction=await h.cmd('tax.jurisdiction.save',{propertyId:property.id,level,registrationStatus:rates[i]?'active':'not-required',registrationReference:'Registration evidence '+level,partner:'Reviewed tax accountant',recipient:'accountant@stay.example',source:'Accountant authorization and registration document in owner custody'})
   const rule=await h.cmd('tax.rule.save',{jurisdictionId:jurisdiction.id,taxType:'lodging',bps:rates[i],from:'2026-01-01',until:'2026-12-31',source:'Owner-supplied effective rule and taxable fee treatment, accountant reviewed'})
   saved.push({jurisdiction,rule})
  }
  return saved
 }
 const rules=await configure(home,'Maine','Example County','Unincorporated',[900,200,0])
 const otherRules=await configure(other,'Colorado','Example Mountain County','Example City',[500,0,100])
 const booking=async(property,channel,start,end)=> (await h.cmd('reservation.request',{propertyId:property.id,channel,start,end,guestName:'Tax guest'})).bookingId
 const direct=await booking(home,'direct','2026-10-01','2026-10-05'),ota=await booking(home,'airbnb','2026-10-10','2026-10-14'),second=await booking(other,'direct','2026-10-03','2026-10-05')
 const unknown=await booking(unsupported,'direct','2026-10-03','2026-10-05')
 await h.cmd('tax.source.preview',{bookingId:unknown,baseCents:100000,exemptCents:0},h.owner,409)
 const source=async(id,base,exempt,ref,channelAmounts)=>{
  const preview=await h.cmd('tax.source.preview',{bookingId:id,baseCents:base,exemptCents:exempt,...(exempt?{exemptionEvidence:'Exempt occupancy certificate retained, partial eligible rent'}:{})})
  return h.cmd('tax.source.record',{bookingId:id,baseCents:base,exemptCents:exempt,...(exempt?{exemptionEvidence:'Exempt occupancy certificate retained, partial eligible rent'}:{}),previewDigest:preview.previewDigest,reference:ref,document:'Actual receipt / channel settlement document kept in owner custody',collections:preview.assessed.map(r=>({ruleId:r.rule.id,month:r.month,channelCents:channelAmounts[r.jurisdiction.level]??0})),confirm:'yes'})
 }
 const stalePreview=await h.cmd('tax.source.preview',{bookingId:direct,baseCents:100000,exemptCents:0})
 const changedRule=await h.cmd('tax.rule.save',{...rules[0].rule,bps:950,source:'Reviewed correction before a source was approved'})
 await h.cmd('tax.source.record',{bookingId:direct,baseCents:100000,exemptCents:0,previewDigest:stalePreview.previewDigest,reference:'STALE-PREVIEW',document:'Document reviewed against the previous rate',collections:stalePreview.assessed.map(r=>({ruleId:r.rule.id,month:r.month,channelCents:0})),confirm:'yes'},h.owner,409)
 await h.cmd('tax.rule.save',{...changedRule,bps:900,source:'Accountant confirmed the original test rate'})
 const directSource=await source(direct,100000,0,'DIRECT-RECEIPT',{})
 const otaSource=await source(ota,100000,20000,'OTA-SETTLEMENT',{state:7200})
 await source(second,100000,0,'SECOND-RECEIPT',{})
 const before=await h.cmd('tax.report.prepare',{propertyId:home.id,month:'2026-10'})
 for(const line of otaSource.lines)await h.cmd('tax.adjust',{lineId:line.id,taxCents:Math.floor(line.taxCents/2),channelCents:Math.floor(line.channelCents/2),baseCents:50000,exemptCents:10000,effectiveDate:'2026-10-15',reference:'OTA-REFUND-'+line.level,reason:'Actual partial refund receipt, channel returned state tax; host returned county tax',confirm:'yes'})
 await h.cmd('tax.report.approve',{id:before.id,revision:before.revision,confirm:'yes'},h.owner,409)
 const report=await h.cmd('tax.report.prepare',{propertyId:home.id,month:'2026-10'})
 assert.deepEqual(report.workItems,[])
 const stateLevy=report.obligations.find(o=>o.jurisdiction.level==='state'),countyLevy=report.obligations.find(o=>o.jurisdiction.level==='county')
 assert.equal(stateLevy.taxCents,12600);assert.equal(stateLevy.channelCents,3600);assert.equal(stateLevy.hostCents,9000)
 assert.equal(countyLevy.hostCents,2800)
 await h.cmd('tax.report.approve',{id:report.id,revision:'stale',confirm:'yes'},h.owner,409)
 await h.cmd('tax.report.approve',{id:report.id,revision:report.revision,confirm:'yes'})
 await h.cmd('tax.evidence.record',{id:report.id,revision:report.revision,jurisdictionId:stateLevy.jurisdiction.id,kind:'acknowledgement',reference:'UNDELIVERED',date:'2026-10-31',document:'Not yet delivered',confirm:'yes'},h.owner,409)
 await h.cmd('tax.report.deliver',{id:report.id,revision:report.revision,confirm:'yes'})
 const state=await h.state(),deliveries=state.taxes.deliveries.filter(d=>d.reportId===report.id)
 assert.equal(deliveries.length,3);assert.ok(deliveries.every(d=>d.status==='sent'))
 const mail=(await h.db.prepare('SELECT message FROM rer_mail_development_outbox ORDER BY sequence').all()).results.map(r=>JSON.parse(r.message))
 assert.ok(mail.some(m=>m.to.includes('accountant@stay.example')&&m.text.includes(report.id)&&m.text.includes(directSource.source.reference)))
 const evidence=async(o,kind,reference,amountCents=0)=>h.cmd('tax.evidence.record',{id:report.id,revision:report.revision,jurisdictionId:o.jurisdiction.id,kind,reference,date:'2026-10-31',document:'Human-checked external document and custody location '+reference,amountCents,confirm:'yes'})
 await evidence(stateLevy,'acknowledgement','STATE-FILING-CONFIRMATION')
 await evidence(countyLevy,'rejection','COUNTY-REJECTION')
 await h.cmd('tax.evidence.record',{id:report.id,revision:report.revision,jurisdictionId:countyLevy.jurisdiction.id,kind:'payment',reference:'NO-ACCEPTANCE',date:'2026-10-31',document:'Payment document',amountCents:2800,confirm:'yes'},h.owner,409)
 const payment=await evidence(stateLevy,'payment','STATE-BANK-PAYMENT',9000);assert.ok(payment.ledgerIds.length)
 await h.cmd('tax.evidence.record',{id:report.id,revision:report.revision,jurisdictionId:stateLevy.jurisdiction.id,kind:'payment',reference:'STATE-OVERPAY',date:'2026-10-31',document:'Duplicate payment document',amountCents:1,confirm:'yes'},h.owner,400)
 const ledger=(await h.state()).ledger.journals.filter(j=>j.propertyId===home.id)
 assert.equal(ledger.flatMap(j=>j.lines).filter(l=>l.account==='taxes').reduce((n,l)=>n+l.creditCents-l.debitCents,0),2800)
 const exported=await h.send(`/api/cabin/taxes/${report.id}.json`,undefined,h.owner);assert.equal(exported.status,200);assert.equal(exported.value.evidence.length,3)
 const frozen=JSON.stringify(exported.value.obligations)
 const originalRule=(await h.state()).taxes.config.find(r=>r.id===rules[0].rule.id)
 await h.cmd('tax.rule.save',{...originalRule,bps:950,source:'New accountant correction source'})
 assert.equal(JSON.stringify((await h.send(`/api/cabin/taxes/${report.id}.json`,undefined,h.owner)).value.obligations),frozen)
 const secondReview=await h.cmd('tax.report.prepare',{propertyId:other.id,month:'2026-10'})
 assert.equal(secondReview.obligations.find(o=>o.jurisdiction.level==='state').hostCents,5000);assert.equal(secondReview.obligations.find(o=>o.jurisdiction.level==='city').hostCents,1000)
 const cleaner=await h.person('TaxCleaner')
 assert.equal((await h.send(`/api/cabin/taxes/${report.id}.json`,undefined,cleaner.cookie)).status,403)
 assert.deepEqual((await h.state(cleaner.cookie)).taxes.sources,[])
 assert.equal((await h.send('/app/taxes',undefined,h.owner)).status,200)
 assert.equal((await h.send(`/api/cabin/taxes/${report.id}.json`)).status,401)
 assert.ok((await h.state()).taxes.workItems.some(i=>i.includes(unsupported.name)))
},{now:'2026-10-15T12:00:00Z'}))

// One money journey covers period selection, overlapping approval, corrections and immutable ledger evidence.
test('quarterly jurisdiction reviews conserve monthly levies across boundaries, overlap, late refunds and restart',()=>run(async h=>{
 const {taxPeriods}=await import('./tax-periods-support.mjs')
 const f=await taxPeriods(h),[state,county]=f.jurisdictions
 const totals=r=>r.obligations.map(o=>[o.jurisdiction.level,o.taxCents,o.channelCents,o.hostCents])
 // Registration evidence must cover the quarter's last date, including a month with no new sources.
 const shortened=await h.cmd('tax.jurisdiction.save',{...county,registrationUntil:'2026-02-28'})
 const expired=await f.prepare('2026-01','quarter',county.id)
 assert.ok(expired.workItems.some(i=>i.includes('expires before this review period ends')))
 await f.approve(expired,h.owner,409)
 await h.cmd('tax.jurisdiction.save',{...shortened,registrationUntil:'2027-12-31'})
 const originalLines=JSON.stringify((await h.state()).taxes.lines),originalJournals=JSON.stringify((await h.state()).ledger.journals)
 const staleQuarter=await f.prepare('2026-02')
 assert.deepEqual(staleQuarter.period,{kind:'quarter',key:'2026-Q1',start:'2026-01-01',end:'2026-04-01'})
 assert.deepEqual(totals(staleQuarter),[['state',3000,900,2100],['county',600,0,600],['city',0,0,0]])
 const january=await f.prepare('2026-01','month',state.id);await f.approve(january)
 const frozenJanuary=await f.exported(january)
 assert.deepEqual(totals(january),[['state',1000,0,1000]])
 // Approving one month invalidates an already prepared overlapping quarter, without changing its draft or ledger.
 await f.approve(staleQuarter,h.owner,409)
 assert.equal((await f.exported(staleQuarter)).status,'draft')
 assert.equal(JSON.stringify((await h.state()).ledger.journals),originalJournals)
 const q1=await f.prepare('2026-03','quarter',state.id),monthlyRace=await f.prepare('2026-02','month',state.id)
 assert.deepEqual(totals(q1),[['state',2000,900,1100]])
 assert.deepEqual(q1.priorReportIds,[january.id])
 assert.deepEqual(new Set(q1.obligations[0].lines.map(l=>l.taxType)),new Set(['lodging','sales']))
 assert.deepEqual(q1.obligations[0].lines.map(l=>l.month).sort(),['2026-02','2026-02','2026-03','2026-03'])
 const cleaner=await h.person('SyntheticTaxCleaner')
 await f.approve(q1,cleaner.cookie,403)
 assert.equal((await f.exported(q1)).status,'draft')
 await f.approve(q1)
 await f.approve(monthlyRace,h.owner,409)
 const spent=await f.prepare('2026-03','month',state.id);assert.deepEqual(spent.obligations,[]);await f.approve(spent,h.owner,409)
 const remainder=await f.prepare('2026-01');assert.deepEqual(totals(remainder),[['county',600,0,600],['city',0,0,0]]);await f.approve(remainder)
 const q2=await f.prepare('2026-04');assert.deepEqual(totals(q2),[['state',1000,900,100],['county',200,0,200],['city',0,0,0]]);await f.approve(q2)
 const q3=await f.prepare('2026-09');assert.deepEqual(q3.obligations,[]);await f.approve(q3,h.owner,409)
 const q4=await f.prepare('2026-12');assert.deepEqual(q4.period,{kind:'quarter',key:'2026-Q4',start:'2026-10-01',end:'2027-01-01'});assert.deepEqual(totals(q4),[['state',1000,0,1000],['county',200,0,200],['city',0,0,0]]);await f.approve(q4)
 assert.equal(JSON.stringify((await h.state()).taxes.lines),originalLines)
 assert.equal(JSON.stringify((await h.state()).ledger.journals),originalJournals,'Review approval never reposts original tax')
 const beforeRefund=await f.prepare('2026-03','quarter',county.id)
 const original=f.quarterEnd.lines.find(l=>l.month==='2026-03'&&l.level==='county')
 const refund=await h.cmd('tax.adjust',{lineId:original.id,effectiveDate:'2026-03-31',taxCents:100,channelCents:0,baseCents:6000,exemptCents:1000,reference:'synthetic-cabin-5',reason:'Late evidenced half refund for the March levy',confirm:'yes'})
 await f.approve(beforeRefund,h.owner,409)
 const supplement=await f.prepare('2026-01','quarter',county.id)
 assert.deepEqual(totals(supplement),[['county',-100,0,-100]])
 assert.deepEqual(supplement.obligations[0].lines.map(l=>l.id),[refund.id])
 assert.ok(supplement.priorReportIds.includes(remainder.id));await f.approve(supplement)
 // A refund accounted for after the quarter belongs to the next period, retaining its original levy link.
 const later=await h.cmd('tax.adjust',{lineId:original.id,effectiveDate:'2026-04-15',taxCents:100,channelCents:0,baseCents:6000,exemptCents:1000,reference:'synthetic-cabin-6',reason:'Remaining refund recorded in the next quarter',confirm:'yes'})
 const q2Supplement=await f.prepare('2026-06','quarter',county.id);assert.deepEqual(q2Supplement.obligations[0].lines.map(l=>l.id),[later.id]);await f.approve(q2Supplement)
 await h.restart()
 assert.deepEqual(await f.exported(january),frozenJanuary,'A frozen monthly review and its exported packets remain unchanged')
 assert.equal((await f.exported(q1)).packets[0].period.key,'2026-Q1')
 const all=await h.state(),approved=all.taxes.reports.filter(r=>r.status==='approved'),ids=approved.flatMap(r=>r.obligations.flatMap(o=>o.lines.map(l=>l.id)))
 assert.equal(new Set(ids).size,ids.length,'No monthly or quarterly review approves the same line twice')
 for(const line of all.taxes.lines.filter(l=>l.hostCents)){
  const j=all.ledger.journals.find(j=>j.id===line.ledgerId);assert.ok(j)
  assert.equal(j.sourceId,line.id)
  assert.equal(j.lines.filter(l=>l.account==='taxes').reduce((n,l)=>n+l.creditCents-l.debitCents,0),line.hostCents)
  assert.equal(j.lines.reduce((n,l)=>n+l.debitCents-l.creditCents,0),0)
 }
 assert.equal(all.ledger.journals.flatMap(j=>j.lines).filter(l=>l.account==='taxes').reduce((n,l)=>n+l.creditCents-l.debitCents,0),all.taxes.lines.reduce((n,l)=>n+l.hostCents,0))
 assert.equal((await h.send(`/api/cabin/taxes/${q1.id}.json`,undefined,cleaner.cookie)).status,403)
 await h.cmd('tax.report.prepare',{propertyId:f.home.id,month:'2026-03',periodKind:'annual'},h.owner,400)
 const nextYear=await f.prepare('2027-01');assert.deepEqual(totals(nextYear),[['state',1000,0,1000],['county',200,0,200],['city',0,0,0]])
 const nextLine=nextYear.obligations[0].lines.find(l=>l.hostCents)
 await h.cmd('ledger.reverse',{id:nextLine.ledgerId,effectiveDate:'2027-01-02'})
 const ledgerBeforeRefusal=JSON.stringify((await h.state()).ledger.journals)
 await f.approve(nextYear,h.owner,409)
 assert.equal(JSON.stringify((await h.state()).ledger.journals),ledgerBeforeRefusal)
 assert.equal((await f.exported(nextYear)).status,'draft')
 // Replayed source capture cannot create another levy or another ledger posting.
 const source=f.february.source,input={bookingId:source.bookingId,baseCents:source.baseCents,exemptCents:0}
 const preview=await h.cmd('tax.source.preview',input),beforeReplay=await h.state()
 await h.cmd('tax.source.record',{...input,previewDigest:preview.previewDigest,reference:source.reference,document:source.document,collections:preview.assessed.map(r=>({ruleId:r.rule.id,month:r.month,channelCents:0})),confirm:'yes'},h.owner,409)
 assert.deepEqual((await h.state()).taxes,beforeReplay.taxes)
 assert.deepEqual((await h.state()).ledger.journals,beforeReplay.ledger.journals)
 const manager=await h.person('SyntheticTaxManager','manager')
 assert.equal((await h.send(`/api/cabin/taxes/${q1.id}.json`,undefined,manager.cookie)).status,200)
 await h.cmd('member.save',{...manager,active:false})
 const beforeRevoked=(await h.state()).taxes
 await h.cmd('tax.report.prepare',{propertyId:f.home.id,month:'2027-01',periodKind:'quarter'},manager.cookie,403)
 await f.approve(nextYear,manager.cookie,403)
 assert.equal((await h.send(`/api/cabin/taxes/${q1.id}.json`,undefined,manager.cookie)).status,403)
 assert.deepEqual((await h.state()).taxes,beforeRevoked)
},{now:'2026-10-28T12:00:00Z'}))
