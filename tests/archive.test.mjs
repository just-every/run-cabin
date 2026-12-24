import { erase } from './privacy-flow.mjs'
import { archiveEdge, populateArchive, checkRestored } from './archive-records.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { getPlatformProxy } from 'wrangler'
import { checkPart } from '@runeditrun/rer/modules/portability/format'
import { harness } from './harness.mjs'
import { homeDay } from './home-calendar.mjs'
import { exportRow } from '../src/cabin/archive/transform.mjs'
import { taxPeriods } from './tax-periods-support.mjs'
const exec = promisify(execFile)
const cli = resolve('node_modules/.bin/rer')
const command = async (cwd, args, expected = 0) => {
  let result
  // These commands own a separate checkout, not the parent verify operation.
  const env = { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' }
  delete env.RER_LOCAL_OPERATION
  delete env.RER_LOCAL_STATE_PATH
  try { result = { ...await exec(cli, [...args], { cwd, env, maxBuffer: 2e6 }), code: 0 } }
  catch (error) { result = error }
  assert.equal(result.code, expected, `${args[0]}: ${result.stdout ?? ''} ${result.stderr ?? ''}`)
}
async function checkout(root) {
  await mkdir(root)
  for (const name of ['package.json','pnpm-lock.yaml','OPERATIONS.json','RUN-LOCALLY.md','ACCEPTANCE.md','SEED-COMMAND-CONTRACT.md','OPERATIONS.md','.node-version','wrangler.jsonc','deploy.json','rer-setup.json','scripts','src','migrations']) await cp(name, join(root,name), { recursive: true })
  await symlink(resolve('node_modules'), join(root,'node_modules'), 'dir')
}
async function approveArchiveBackup(h,property,assignee) {
  const zone='America/New_York',start=homeDay(3,zone),end=homeDay(6,zone)
  const {bookingId}=await h.cmd('reservation.request',{propertyId:property.id,channel:'airbnb',start,end,guestName:'Archive guest',guestEmail:'archive-guest@stay.example'})
  const {revision}= (await h.state()).bookings.find(b=>b.id===bookingId)
  const input={bookingId,revision}
  const failure=await h.cmd('readiness.lock.report',{...input,assigneeId:assignee.id,note:'Keypad did not respond'})
  const instructions='Meet the host beside the blue garden shed.'
  await h.cmd('readiness.lock.approve',{...input,failureRevision:failure.revision,window:JSON.stringify([start,end,'16:00','10:00',zone]),instructions})
  const stored=JSON.parse((await h.db.prepare("SELECT data FROM cb_records WHERE kind='lockFailures' AND id=?").bind(failure.id).first()).data)
  const {bodySealed,...approval}=stored.approval
  assert.ok(bodySealed)
  return {record:{...stored,approval:{...approval,retired:true}},bodySealed,instructions}
}
test('DATA-001: archived review rows from before private feedback still validate unchanged', () => {
  const legacy = { kind: 'scheduled', id: 'legacy-review', revision: '1', data: JSON.stringify({
    id: 'legacy-review', revision: '1', rule: 'review', status: 'sent', content: 'Thank you for staying.'
  }) }
  assert.deepEqual(exportRow('cb_records', legacy), legacy)
})
test('DATA-001: public CLI archive round trip refuses damaged or populated stores and respects erasure', { timeout: 420_000 }, async () => {
  const temporary = await mkdtemp(join(tmpdir(),'cabin-archive-')), source=join(temporary,'source'), restored=join(temporary,'restored'), erased=join(temporary,'erased')
  let h
  try {
    for (const path of [source,restored,erased]) await checkout(path)
    await exec(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'),'d1','migrations','apply','foundation','--local'], { cwd:source, env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}, maxBuffer:2e6 })
    h=await harness({root:source,outbound:archiveEdge})
    const preview=await h.cmd('import.preview',{csv:'Property ID,Property name,Owner name,Owner email,Commission (%),Register reference\nhome-one,Temporary property,Temporary host,temporary@stay.example,15,REG-042\n'})
    await h.cmd('import.approve',{id:preview.id,fingerprint:preview.fingerprint})
    const p=(await h.state()).properties[0]
    const cleaner=await h.person('Taylor')
    const d=await h.cmd('calendar.prepare',{propertyId:p.id,channel:'Airbnb',calendar:'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:archive-stay\r\nDTSTART;VALUE=DATE:20260101\r\nDTEND;VALUE=DATE:20260105\r\nSUMMARY:Archive stay\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'})
    await h.cmd('calendar.approve',{id:d.id,revision:d.revision})
    const booking=(await h.state()).bookings[0]
    const turnover=await h.cmd('turnover.prepare',{bookingId:booking.id,cleanerId:cleaner.id,checklist:['Linen changed']})
    await h.cmd('turnover.approve',{id:turnover.id,revision:turnover.revision})
    await h.cmd('turnover.complete',{id:turnover.id,revision:turnover.revision,checks:turnover.checklist,photo:(await readFile('tests/fixtures/checklist.png')).toString('base64'),mimeType:'image/png',caption:'Linen ready'},cleaner.cookie)
    const dispute=await h.cmd('direct.chargeback.open',{bookingId:booking.id,reference:'ARCHIVE-DISPUTE',reason:'Guest disputed the charge.',dueAt:'2026-01-14T18:45'})
    await h.cmd('direct.chargeback.approve',{id:dispute.id,revision:dispute.revision,confirm:'yes'})
    const packetPath=`/api/cabin/direct/chargebacks/${dispute.id}/${dispute.revision}/packet.json`
    const packet=await h.send(packetPath,undefined,h.owner)
    assert.equal(packet.status,200)
    assert.equal(packet.value.dueAt,'2026-01-14T18:45:00.000Z')
    assert.equal(packet.value.packet.turnovers[0].photos[0].base64,(await readFile('tests/fixtures/checklist.png')).toString('base64'))
    const taxes=await taxPeriods(h),[state]=taxes.jurisdictions
    const report=await taxes.prepare('2026-01','month')
    const approved=await taxes.approve(report)
    const target={id:report.id,revision:report.revision,jurisdictionId:state.id,date:approved.approvedAt.slice(0,10),confirm:'yes'}
    const taxPacketPath=`/api/cabin/taxes/${report.id}/packets/${state.id}.json`
    const taxPacket=await h.send(taxPacketPath,undefined,h.owner)
    assert.equal(taxPacket.status,200)
    const handoff=await h.cmd('tax.report.handoff',{...target,destination:'State authority',method:'Portal',reference:'ARCHIVE-HANDOFF'})
    const evidence=[]
    for(const [kind,reference,amountCents] of [['rejection','ARCHIVE-REJECTED',0],['acknowledgement','ARCHIVE-ACCEPTED',0],['payment','ARCHIVE-PAID',1000]]){
      evidence.push(await h.cmd('tax.evidence.record',{...target,kind,reference,amountCents,document:'Document in finance archive'}))
    }
    const proof=await populateArchive(h,p,cleaner)
    const backup=await approveArchiveBackup(h,p,cleaner)
    const payment=await h.cmd('tax.workpaper.payment',{legalEntity:'Archive host',payeeName:'Private workpaper contractor',
      payeeReference:'PRIVATE-WORKPAPER-VENDOR',reference:'PRIVATE-WORKPAPER-EVIDENCE',paidOn:'2025-12-30',amount:'42.50',confirm:'yes'})
    await h.cmd('tax.workpaper.review',{year:'2025',sourceId:payment.id,classification:'compensation'})
    const workpapers=await h.send('/app/workpapers?year=2025',undefined,h.owner)
    const digest=workpapers.text.match(/name="digest" value="([a-f0-9]{64})"/)?.[1]
    assert.ok(digest, 'completed workpaper is ready to freeze')
    await h.cmd('tax.workpaper.freeze',{year:'2025',digest,confirm:'yes'})
    const reviewAddress = 'review-guest@stay.example', day = n => homeDay(n, 'America/New_York')
    const feedbackStay = await h.cmd('reservation.request', { propertyId: p.id, channel: 'direct', guestName: 'Review Guest', guestEmail: reviewAddress, start: day(-6), end: day(-5) })
    assert.equal(feedbackStay.status,'accepted')
    const mails = (await h.db.prepare('SELECT message FROM rer_mail_development_outbox').all()).results.map(row => JSON.parse(row.message))
    const mailed = mails.find(message => message.to.includes(reviewAddress) && message.subject.startsWith('Thank you for staying'))
    assert.ok(mailed)
    const feedbackUrl = new URL(mailed.text.match(/https?:\/\/\S+\/stay-feedback\/\S+/)[0])
    const feedbackResponse = await h.mf.dispatchFetch(feedbackUrl.href, { method: 'POST', headers: { origin: h.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ rating: 2, comment: 'One lamp was broken.' }) })
    assert.equal(feedbackResponse.status, 200)
    const feedbackState = await h.state()
    const review = feedbackState.scheduled.find(row => row.bookingId === feedbackStay.bookingId && row.rule === 'review')
    const feedbackCase = feedbackState.recoveries.find(row => row.bookingId === feedbackStay.bookingId && row.issue?.source === 'feedback')
    assert.equal(review.feedback.comment, 'One lamp was broken.')
    assert.ok(feedbackCase)
    const profile=await h.cmd('property.profile',{
      propertyId:p.id, homeRevision:(await h.state()).homeSettings.find(row=>row.propertyId===p.id)?.revision,
      address:'18 Lake Road, Portland, Maine', timeZone:'America/New_York',
      occupancyLimit:4, amenities:['Lake access'], houseRules:'Quiet after 10 pm', listingIds:{airbnb:'AIR-ARCHIVE'},
      photos:[{photo:(await readFile('tests/fixtures/checklist.png')).toString('base64'),mimeType:'image/png'}],
    })
    await h.cmd('direct.site.save',{name:'Archive host',origin:'https://archive.example.com',color:'#214d3d',pages:[{slug:'about',title:'Our hosts',body:'Retained public page'}],
      listings:[{propertyId:p.id,description:'Shared archive description',photoIds:[profile.photos[0].id]}]})
    const originalPreview=await h.cmd('listing.prepare',{propertyId:p.id})
    await h.cmd('listing.approve',{propertyId:p.id,revision:originalPreview.revision})
    await h.cmd('listing.override',{propertyId:p.id,revision:(await h.db.prepare("SELECT revision FROM cb_records WHERE kind='listingReviews'").first()).revision,channel:'airbnb',description:'Archived channel override'})
    const listing=await h.cmd('listing.prepare',{propertyId:p.id})
    await h.cmd('listing.approve',{propertyId:p.id,revision:listing.revision})
    const listingPath=`/api/cabin/listing-reviews/${p.id}/${listing.revision}/airbnb.json`
    const download=await h.send(listingPath,undefined,h.owner)
    assert.equal(download.status,200)
    assert.equal(download.value.description,'Archived channel override')
    const manager=await h.cmd('member.save',{name:'Archive Manager',email:'archive-manager@stay.example',pmsRole:'manager',propertyIds:[p.id],actions:['reservations:read','reservation.create'],active:true})
    await h.cmd('member.invite',{id:manager.id});await h.signIn(manager.email)
    const apiKey=await h.cmd('reservationApi.issue',{memberId:manager.id,propertyId:p.id,label:'Archive credential excluded'})
    const apiHash=(await h.db.prepare('SELECT token_hash FROM cb_reservation_api_credentials').first()).token_hash
    const apiPath='/api/cabin/v1/properties/'+p.id+'/reservations',apiHeaders={authorization:'Bearer '+apiKey.token}
    const apiInput={sourceId:'ARCHIVE-API',guestName:'Archive API guest',guestEmail:'archive-api@stay.example',
      guestPhone:'+12025550112',arrivalTime:'17:30',start:homeDay(200,'America/New_York'),end:homeDay(203,'America/New_York'),
      policyName:'Recorded manual terms',rentCents:50000,feesCents:7500,taxCents:3000,retainedBps:2000,noShowBps:10000}
    const idempotency={'idempotency-key':'archive-api-stay'}
    const apiStay=await h.send(apiPath,apiInput,'',{...apiHeaders,...idempotency})
    assert.equal(apiStay.status,201,apiStay.text)
    const apiRecord=JSON.parse((await h.db.prepare('SELECT data FROM cb_records WHERE id=?').bind(apiStay.value.id).first()).data)
    proof.journals=(await h.db.prepare('SELECT data FROM cb_ledger_journals ORDER BY id').all()).results.map(row=>row.data)
    const identity={auth:h.auth,owner:h.owner}
    await h.close();h=null
    h=await harness({root:source,...identity,outbound:archiveEdge,installation:'examples/brightpath-physio'})
    const adaptedOwner=await h.signIn(h.auth.OWNER_EMAIL)
    const clinic=await h.cmd('property.save',{
     name:'Temporary Leeds clinic',ownerName:'Clinic Facilities',ownerEmail:'facilities@brightpath.example',commissionBps:0,
    },adaptedOwner)
    await h.cmd('home.settings',{propertyId:clinic.id,address:'Leeds',checklist:['Check equipment']},adaptedOwner)
    const repair=await h.cmd('task.raise',{
     propertyId:p.id,title:'Replace the plinth switch',category:'treatment-equipment',blocking:true,
    },adaptedOwner)
    const accepted=await h.cmd('work.accept',{id:repair.id,revision:repair.revision},adaptedOwner)
    const completedRepair=await h.cmd('work.complete',{
     id:repair.id,revision:accepted.revision,checks:['Verify repair'],note:'Switch replaced, awaiting inspection',
     photos:[{photo:(await readFile('tests/fixtures/checklist.png')).toString('base64'),mimeType:'image/png'}],
    },adaptedOwner)
    assert.equal(completedRepair.status,'open')
    const key=await h.cmd('agent.create',{label:'Excluded secret'},adaptedOwner)
    const agentHash=(await h.db.prepare('SELECT token_hash FROM cb_agent_keys').first()).token_hash
    await h.db.prepare('CREATE TABLE IF NOT EXISTS rer_first_run (hash TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)').run()
    await h.db.prepare("INSERT OR IGNORE INTO rer_first_run(hash, applied_at) VALUES('archive-first-run', '2026-12-03T00:00:00.000Z')").run()
    await h.close();h=null
    const old=join(temporary,'before.rer'),later=join(temporary,'later.rer'),again=join(temporary,'again.rer')
    await command(source,['export','--output',old])
    const bytes=await readFile(old,'utf8');assert.ok(bytes.includes('Temporary property'));assert.ok(!bytes.includes('Excluded secret'));assert.ok(!bytes.includes(agentHash));assert.ok(!bytes.includes(key.token));assert.ok(!bytes.includes(proof.sealed));for(const token of proof.privateLinks)assert.ok(!bytes.includes(token), 'Private capability remained in '+bytes.split('\n').filter(Boolean).map(JSON.parse).filter(r=>r.kind==='part').flatMap(r=>r.items).filter(i=>JSON.stringify(i).includes(token)).map(i=>i.table+':'+i.row?.kind+':'+Object.entries(JSON.parse(i.row?.data??'{}')).filter(([k,v])=>JSON.stringify(v).includes(token)).map(([k])=>k).join(',')).join(','))
    assert.ok(!bytes.includes(apiKey.token)&&!bytes.includes(apiHash)&&!bytes.includes('Archive credential excluded'),'reservation credentials are excluded')
    assert.doesNotMatch(bytes,/Private workpaper contractor|PRIVATE-WORKPAPER-VENDOR|PRIVATE-WORKPAPER-EVIDENCE/)
    const manifest=JSON.parse(bytes.split('\n',1)[0])
    for(const table of ['rer_first_run','cb_1099_payments','cb_1099_reviews','cb_1099_exports'])assert.ok(manifest.excludedTables.includes(table),table)
    assert.ok(!bytes.includes(backup.instructions)&&!bytes.includes(backup.bodySealed),'backup instructions stay installation-local')
    async function checkRestoredInstallation() {
      await command(restored,['import','--input',old,'--yes'])
      await command(restored,['export','--output',again])
      let outbound=0
      h=await harness({root:restored,...identity,outbound:request=>{outbound++;return new URL(request.url).pathname==='/fresh.ics'?archiveEdge(request):new Response('Refused',{status:599})}})
      const signed=await h.signIn(h.auth.OWNER_EMAIL), saved=await h.state(signed)
      const operators=await h.send('/auth/operators',undefined,signed)
      assert.equal(operators.status,200)
      const heldCleaner=operators.value.find(operator=>operator.email===cleaner.email)
      assert.equal(heldCleaner?.status,'inactive')
      const reactivation=await h.send('/auth/operator/status',{operatorId:heldCleaner.id,status:'active'},signed)
      assert.equal(reactivation.status,409)
      assert.equal(reactivation.value.error,'invitation_required')
      const setup=await h.mf.dispatchFetch(h.origin+'/setup',{method:'POST',headers:{origin:h.origin,cookie:signed,'content-type':'application/x-www-form-urlencoded'},body:'confirm=yes',redirect:'manual'})
      assert.equal(setup.status,303)
      assert.equal(setup.headers.get('location'),'/app')
      assert.equal(saved.turnovers.find(t=>t.id===turnover.id).status,'completed')
      assert.ok(saved.importJobs.some(j=>j.status==='completed'))
      assert.equal((await h.send(`/api/cabin/turnovers/${turnover.id}/photo`,undefined,signed)).status,200)
      const restoredSite=JSON.parse((await h.db.prepare("SELECT data FROM cb_booking_site WHERE id='site'").first()).data)
      assert.equal(restoredSite.pages[0].body,'Retained public page');assert.equal(restoredSite.domainVerified,false);assert.equal(restoredSite.domainChallenge,'')
      assert.deepEqual(JSON.parse((await h.db.prepare('SELECT data FROM cb_records WHERE id=?').bind(apiStay.value.id).first()).data),{...apiRecord,restorePaused:true})
      assert.equal((await h.send(apiPath,undefined,'',apiHeaders)).status,401)
      const restoredGrant={memberId:manager.id,propertyId:p.id,label:'Restored integration'}
      await h.cmd('reservationApi.issue',restoredGrant,signed,409)
      const invitation=await h.send('/auth/invite',{email:manager.email,displayName:manager.name,role:'member'},signed)
      assert.equal(invitation.status,202)
      await h.signIn(manager.email)
      const restoredKey=await h.cmd('reservationApi.issue',restoredGrant,signed)
      const replay=await h.send(apiPath,apiInput,'',{authorization:'Bearer '+restoredKey.token,...idempotency})
      assert.equal(replay.status,200,replay.text)
      assert.deepEqual(replay.value,apiStay.value)
      assert.equal(saved.bookings.find(row=>row.id===booking.id).restorePaused,true)
      const restoredPayments=await h.send('/app/direct?reservation='+booking.id,undefined,signed)
      assert.equal(restoredPayments.status,200)
      assert.match(restoredPayments.text,/ARCHIVE-DISPUTE/)
      assert.ok(restoredPayments.text.includes(packetPath))
      const restoredPacket=await h.send(packetPath,undefined,signed)
      assert.equal(restoredPacket.status,200)
      assert.equal(restoredPacket.text,packet.text)
      assert.deepEqual(saved.scheduled.find(row => row.id === review.id).feedback, review.feedback)
      assert.deepEqual(saved.recoveries.find(row => row.id === feedbackCase.id).issue, feedbackCase.issue)
      assert.equal(saved.recoveries.find(row => row.id === feedbackCase.id).reason, feedbackCase.reason)
      const restoredMessage = saved.messages.find(message => message.id === review.messageId)
      assert.equal(restoredMessage.status, 'sent')
      assert.equal(restoredMessage.feedbackLinkIssued, undefined)
      assert.equal((await h.send(feedbackUrl.pathname)).status, 404)
      const restoredBackup=await h.db.prepare("SELECT data FROM cb_records WHERE kind='lockFailures' AND id=?").bind(backup.record.id).first()
      assert.ok(restoredBackup,'restored database retains the lock failure')
      assert.deepEqual(JSON.parse(restoredBackup.data),backup.record)
      assert.equal((await h.send(taxPacketPath,undefined,signed)).text,taxPacket.text)
      const taxReview=await h.send(`/api/cabin/taxes/${report.id}.json`,undefined,signed)
      assert.equal(taxReview.status,200)
      assert.deepEqual(taxReview.value.deliveries,[handoff])
      assert.deepEqual(taxReview.value.evidence.sort((a,b)=>a.sequence-b.sequence),evidence)
      assert.deepEqual(evidence.map(row=>row.sequence),[1,2,3])
      assert.deepEqual(taxReview.value.balances.find(row=>row.jurisdictionId===state.id),{jurisdictionId:state.id,hostCents:1000,paidCents:1000,remainingCents:0,filingStatus:'filed'})
      const restoredDownload=await h.send(listingPath,undefined,signed)
      assert.equal(restoredDownload.status,200)
      assert.deepEqual(restoredDownload.value,download.value)
      assert.equal((await h.db.prepare("SELECT COUNT(*) AS n FROM cb_approvals WHERE kind='listing'").first()).n,2)
      const restoredRepair=saved.tasks.find(row=>row.id===repair.id)
      assert.deepEqual(restoredRepair,completedRepair)
      assert.equal((await h.send('/api/cabin/photos/'+restoredRepair.work.completed.photos[0].id,undefined,signed)).status,200)
      const register=await h.send('/api/cabin/maintenance.csv?category=treatment-equipment',undefined,signed)
      assert.equal(register.status,200)
      assert.match(register.text,/"Replace the plinth switch","treatment-equipment","open","Yes"/)
      assert.equal(saved.homeSettings.find(row=>row.propertyId===clinic.id).timeZone,'Europe/London')
      const settingsPage=await h.send('/app/turnovers',undefined,signed)
      assert.equal(settingsPage.status,200)
      assert.match(settingsPage.text,/<option value="Europe\/London" selected>/)
      const calendar=await checkRestored(h,signed,proof)
      assert.equal(outbound,0)
      const sharing=(await h.accessState(signed)).sharing.find(p=>p.id==='calendars')
      await h.cmd('provider.sharing',{id:sharing.id,revision:sharing.revision,enabled:true,confirm:'yes'},signed)
      const reconnected=await h.cmd('channel.update',calendar,signed)
      assert.equal(outbound,1)
      assert.equal(reconnected.connection.id,proof.calendar.id)
      assert.equal(reconnected.connection.restorePaused,undefined)
      assert.equal(reconnected.connection.syncHistory[0].outcome,'recovered')
      assert.deepEqual(reconnected.connection.syncHistory.slice(1),proof.calendar.syncHistory)
      await h.close();h=null
      const parts=text=>text.split('\n').filter(Boolean).map(JSON.parse).filter(r=>r.kind==='part')
      const original=parts(bytes), roundTrip=parts(await readFile(again,'utf8'))
      const items=(archive,table)=>archive.flatMap(part=>part.items).filter(item=>item.table===table)
      assert.equal(items(original,'cb_properties').find(item=>item.row.id===p.id)?.row.register_reference,'REG-042')
      const [claim]=items(original,'oa_bootstrap')
      const cancellations=new Map(items(original,'oa_invitation_cancellations').map(({row})=>[row.operator_id,row]))
      const expectedOperators=items(original,'oa_operators').map(item=>{
        const {row}=item
        if(row.id===claim.row.claim_id||row.email.toLowerCase().endsWith('@dev.localhost'))return item
        const version=row.version+Number(row.status!=='inactive')
        cancellations.set(row.id,{operator_id:row.id,operator_version:version})
        return {...item,row:{...row,status:'inactive',version}}
      })
      assert.deepEqual(items(roundTrip,'oa_operators'),expectedOperators)
      assert.deepEqual(new Map(items(roundTrip,'oa_invitation_cancellations').map(({row})=>[row.operator_id,row])),cancellations)
      assert.equal(items(roundTrip,'oa_invitation_cancellations').length,cancellations.size)
      const unaffected=archive=>archive.map(part=>part.items.filter(item=>!['oa_operators','oa_invitation_cancellations'].includes(item.table))).filter(group=>group.length)
      assert.deepEqual(unaffected(roundTrip),unaffected(original))
      for(const [index,part] of roundTrip.entries())await checkPart(part,index)
      await command(restored,['import','--input',old,'--yes'],4)
    }
    async function checkErasedInstallation() {
      const corrupt=join(temporary,'corrupt.rer');await writeFile(corrupt,bytes.replace('Temporary property','Changed property'),{mode:0o600})
      // Checksum damage is a transfer failure (1); restore policy conflicts remain 4.
      await command(erased,['import','--input',corrupt,'--yes'],1)
      let original=await harness({root:source,...identity})
      try {
        const eraser=await original.signIn(original.auth.OWNER_EMAIL),guest=(await original.state(eraser)).bookings.find(b=>b.guestEmail==='archive-guest@stay.example')
        await erase(original,{entity:'guest',id:guest.id,revision:guest.revision},eraser)
      } finally { await original.close() }
      // The home is still there, so only the guest's erasure can refuse the older archive.
      const without=join(temporary,'without-guest.rer')
      await command(source,['export','--output',without])
      await command(erased,['import','--input',old,'--journal',without,'--yes'],4)
      original=await harness({root:source,...identity})
      try {
        const eraser=await original.signIn(original.auth.OWNER_EMAIL)
        await erase(original,{entity:'property',id:p.id,revision:p.revision},eraser)
        assert.equal((await original.send(listingPath,undefined,eraser)).status,404)
        assert.equal((await original.db.prepare("SELECT COUNT(*) AS n FROM cb_records WHERE kind='listingReviews'").first()).n,0)
        assert.equal((await original.db.prepare("SELECT COUNT(*) AS n FROM cb_approvals WHERE kind='listing'").first()).n,0)
      } finally { await original.close() }
      await command(source,['export','--output',later])
      await command(erased,['import','--input',old,'--journal',later,'--yes'],4)
      await command(erased,['import','--input',later,'--yes'])
      const proxy=await getPlatformProxy({configPath:join(erased,'wrangler.jsonc'),persist:{path:join(erased,'.wrangler/state/v3')},remoteBindings:false})
      try { assert.equal(await proxy.env.DB.prepare('SELECT id FROM cb_properties WHERE id=?').bind(p.id).first(),null); assert.equal(await proxy.env.DB.prepare('SELECT id FROM cb_records WHERE id=?').bind(proof.rateDiscrepancy.id).first(),null); assert.equal(await proxy.env.DB.prepare("SELECT id FROM cb_records WHERE kind='chargebackCases' AND id=?").bind(dispute.id).first(),null);for(const table of ['cb_photos','cb_message_attachments','cb_guest_guide_files','cb_guest_challenges','cb_guest_sessions','cb_guest_limits'])assert.equal((await proxy.env.DB.prepare('SELECT count(*) AS n FROM '+table).first()).n,0) }
      finally { await proxy.dispose() }
    }
    // Both journeys use the saved archive and own separate installations.
    // Wait for both before removing the working directories, even if one fails.
    const results=await Promise.allSettled([checkRestoredInstallation(),checkErasedInstallation()])
    for (const result of results) if (result.status==='rejected') throw result.reason
  } finally { if(h)await h.close();await rm(temporary,{recursive:true,force:true}) }
})
