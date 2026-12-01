import { rooms } from './capacity-support.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {cp,mkdir,mkdtemp,readFile,rm,symlink} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {quoteDay,quoteHarness} from './quotes-support.mjs'
import {harness} from './harness.mjs'
const exec=promisify(execFile)
test('RES-006 / DATA-001: public archive restore retains quoted terms without reviving links, inventory holds or email', {timeout:240000},async()=>{
 const temporary=await mkdtemp(join(tmpdir(),'cabin-quotes-archive-')),source=join(temporary,'source'),restored=join(temporary,'restored'),erased=join(temporary,'erased'),archive=join(temporary,'quotes.rer'),journal=join(temporary,'later.rer');let h
 try{
  for(const root of [source,restored,erased]){
   await mkdir(root)
   for(const name of ['package.json','pnpm-lock.yaml','OPERATIONS.json','RUN-LOCALLY.md','ACCEPTANCE.md','SEED-COMMAND-CONTRACT.md','OPERATIONS.md','.node-version','wrangler.jsonc','deploy.json','rer-setup.json','scripts','src','migrations'])await cp(name,join(root,name),{recursive:true})
   await symlink(resolve('node_modules'),join(root,'node_modules'),'dir')
  }
  const env={...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'};delete env.RER_LOCAL_OPERATION;delete env.RER_LOCAL_STATE_PATH
  await exec(process.execPath,[resolve('node_modules/wrangler/bin/wrangler.js'),'d1','migrations','apply','foundation','--local'],{cwd:source,env,maxBuffer:2e6})
  h=await quoteHarness({root:source});const {a,b,profile}=await rooms(h,h.p)
  const settings=(await h.state()).homeSettings.find(row=>row.propertyId===h.p.id)
  await h.cmd('property.profile',{propertyId:h.p.id,revision:profile.revision,homeRevision:settings.revision,roomPool:true})
  const assigned=await h.cmd('reservation.create',{propertyId:h.p.id,roomAssignment:'automatic',method:'phone',channel:'direct',sourceId:'POOL-ARCHIVE',guestName:'Rae Guest',start:quoteDay(21),end:quoteDay(23),rentDollars:'300',policyName:'Phone booking terms'})
  const quote=await h.cmd('quote.issue',h.input),path=await h.link(quote),identity={auth:h.auth,owner:h.owner}
  const {inquirySource,sourceInquiry}=await import('./inquiries-support.mjs'),inquiryDoor=await inquirySource(h,{cleaner:false,name:'ZZ synthetic lakeside cabin'})
  await inquiryDoor.settings();await inquiryDoor.read([sourceInquiry],'succeeded',null);await inquiryDoor.review((await h.state()).inquiries[0])
  const inquiryProof=(await h.state()).inquiries[0]
  await h.close();h=null
  const cli=resolve('node_modules/.bin/rer')
  await exec(cli,['export','--output',archive],{cwd:source,env,maxBuffer:2e6})
  const bytes=await readFile(archive,'utf8');assert.ok(!bytes.includes(path.split('/').at(-1)),'archive omits the private quote capability');assert.match(bytes,/Alex Rivera/,'business terms remain portable')
  await exec(cli,['import','--input',archive,'--yes'],{cwd:restored,env,maxBuffer:2e6})
  let outbound=0;h=await harness({root:restored,...identity,outbound:()=>{outbound++;assert.fail('Restored quotes must cause no external action')}})
  const cookie=await h.signIn(h.auth.OWNER_EMAIL),saved=await h.state(cookie)
  const pool=saved.propertyProfiles.find(p=>p.propertyId===saved.staffQuotes[0].propertyId)
  assert.deepEqual(pool.inventoryUnits,[a.id,b.id].sort())
  assert.equal(pool.roomPool,true)
  const restoredBooking=saved.bookings.find(b=>b.id===assigned.id)
  assert.deepEqual([restoredBooking.propertyId,restoredBooking.start,restoredBooking.end,restoredBooking.autoAssignedRoom],[assigned.propertyId,assigned.start,assigned.end,true])
  assert.equal(restoredBooking.lifecycle.history[0].autoAssignedRoom,true)
  assert.equal(restoredBooking.restorePaused,true)
  assert.equal(saved.staffQuotes.length,1);assert.equal(saved.staffQuotes[0].versions[0].price.totalCents,58300);assert.equal(saved.staffQuotes[0].versions[0].price.cancellationPolicy.retainedBps,5000)
  assert.equal((await h.send(path)).status,404,'old quote link cannot be accepted after restore')
  assert.deepEqual(saved.bookings.filter(b=>b.status==='confirmed').map(b=>b.id),[assigned.id],'only the confirmed reservation keeps its inventory')
  const restoredInquiry=saved.inquiries.find(q=>q.id===inquiryProof.id)
  assert.equal(restoredInquiry.restorePaused,true);assert.equal(restoredInquiry.deadline,inquiryProof.deadline);assert.equal(restoredInquiry.quoteCents,58325)
  assert.equal(saved.threadCases.find(r=>r.id===inquiryProof.threadId).status,'answered')
  const restoredConversation=saved.messages.filter(m=>m.ref===inquiryProof.threadRef)
  assert.equal(restoredConversation.length,1);assert.equal(restoredConversation[0].text,sourceInquiry.message);assert.ok(restoredConversation.every(m=>m.status==='discarded'))
  await h.cmd('inquiry.review',{id:restoredInquiry.id,revision:restoredInquiry.revision,sourceThreadId:restoredInquiry.sourceThreadId,confirm:'yes'},cookie,409)
  await (await h.mf.getWorker()).scheduled({cron:'*/5 * * * *'});assert.equal(outbound,0)
  await h.close();h=await harness({root:source,...identity,outbound:()=>assert.fail('Inquiry erasure cannot cause an external action')})
  const sourceOwner=await h.signIn(h.auth.OWNER_EMAIL),currentInquiry=(await h.state(sourceOwner)).inquiries.find(q=>q.id===inquiryProof.id)
  await h.cmd('inquiry.erase',{id:currentInquiry.id,revision:currentInquiry.revision,confirm:'yes'},sourceOwner)
  assert.equal((await h.state(sourceOwner)).inquiries.find(q=>q.id===inquiryProof.id).status,'erased')
  await h.close();h=null
  await exec(cli,['export','--output',journal],{cwd:source,env,maxBuffer:2e6})
  await assert.rejects(exec(cli,['import','--input',archive,'--journal',journal,'--yes'],{cwd:erased,env,maxBuffer:2e6}),error=>error.code===4,'a later inquiry erasure journal refuses an older unredacted archive')
 }finally{if(h)await h.close();await rm(temporary,{recursive:true,force:true})}
})
