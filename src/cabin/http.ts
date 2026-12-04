import { workspace } from './customization'
import { filterTasks, maintenanceCsv } from './work-orders/register'
import { answerQuestion } from './questions/read'
import { readPageData } from './pages'
import { backupEntryCommand } from './readiness/backup'
import { approveBackupEntry, lockReadinessAction, reportLockFailure } from './locks/backup'
import { reportSharingState,downloadReportArtifact } from './reports/sharing'
import { rentalOwnerResponse } from './permissions/rental-owner'
import { ownerAction } from './owners/actions'
import { commandScope } from './permissions/commands'
import { chargebackCases,chargebackDownload,chargebackPath } from './direct/chargebacks'
import type { ChargebackForm } from './direct/chargeback-ui'
import { readScope } from './permissions/reads'
import { hasAction } from './permissions/policy'
import { reservationApiActor,reservationApiCredentialCommand,reservationApiCredentials } from './permissions/reservation-api'
import { readReport } from './reports/read'
import { reportCsv } from './reports/export'
import { filterProperties, propertyQuery, propertyRegisterCsv } from './properties/register'
import { staffQuoteCommand } from './reservations/quotes'
import { reservationApi,reservationApiPath } from './reservations/api'
import { channelAgentCommand } from './channel-agent/commands'
import { runnerOperation,evidence } from './channel-agent/runner'
import { sweepClosureExceptions } from './channel-agent/closures'
import { promotionRows } from './promotions/store'
import { unseal } from './seal'
import { approveGapAction,type PromotionOffer } from './promotions/types'
import { promotionCommand } from './promotions/commands'
import { promotionGuestResponse } from './promotions/guest'
import { stayFeedbackResponse } from './guests/feedback'
import { bodyBytes } from './request-body'
import { lifecyclePreferences } from './inbox/preferences'
import { ordinaryOutput } from './connections/redaction'
import { accessSecrets,ordinaryState,accessDetails } from './connections/access'
import { approvedStatement } from './statements'
import { privacyDownload } from './privacy/download'
import { restoreCommand } from './archive/review'
import { sharingCommand } from './connections/store'
import { load } from './storage'
import { documentDownload } from './agreements/ui'
import { agreementOf } from './agreements/records'
import { taxCommand } from './taxes/commands'
import { taxExport } from './taxes/export'
import type { WorkpaperForm } from './taxes/workpapers-ui'
import { canReadWorkpapers, downloadWorkpaper, readWorkpapers, requireWorkpapers, workpaperCommand, workpaperPage } from './taxes/workpapers'
import { importHistory } from './audit/imports'
import { history, exportHistory } from './audit/read'
import { record } from './audit/write'
import { assertLive } from './storage'
import { ledgerState } from './ledger/store'
import { isPayoutBatchPreview, type PayoutBatchPreview } from './finance/banking/payout-batch'
import { csvCell } from './statements'
import { recoveryWording } from './recovery/wording'
import { authResponse } from '../auth.server'
import { qboCommand, callback as qboCallback, qboState } from './finance/qbo'
import { quickBooksCommand } from './finance/quickbooks'
import { booksCommand, exportBooks } from './finance/books'
import { portalState } from './owners/access'
import { portalPage } from './owners/ui'
import { ownersResponse } from './owners/http'
import { financeImport } from './finance/import'
import { resendStatement } from './finance/delivery'
import { runtimeBindings,type Bindings } from '../auth.server'
import { command,snapshot,turnoverPhoto } from './domain'
import { statementCsv } from './statements'
import { importCommand } from './movein'
import { principal,credentialCommand } from './credentials'
import { channelCommand } from './channels'
import { listingCommand, listingDownload, listingPage, listingPhoto } from './listings/review'
import { icalExportResponse } from './ical-export'
import { settle } from './settle'
import { guestStayResponse } from './guest'
import { fail,need,type Actor } from './model'
import { renderApp,type Extras } from './ui'
import { readyMessage } from './ui/turnovers'
import { bookingResponse } from './direct/http'
import { rateFileLimit } from './pricing/planner'
import { directCommand } from './direct/admin'
import { readRateComparison } from './pricing/comparison'
import { stay } from './direct/store'
import { signedAgreement } from './direct/public-ui'
import { manager } from './model'
import { inboxCommand } from './inbox/commands'
import { downloadMessageAttachment } from './inbox/attachments'
import { smsResponse } from './inbox/sms'
import { propertyName } from './ui/shared'
const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow'}
const json=(value:unknown,status=200)=>Response.json(value,{status,headers})
const pages=new Set(['/app','/app/reports','/app/questions','/app/calendar','/app/readiness','/app/turnovers','/app/maintenance','/app/statements','/app/people','/app/guests','/app/import','/app/agent','/app/direct','/app/direct/rates','/app/books','/app/taxes',workpaperPage,'/app/ledger','/app/activity','/app/inbox','/app/reservations','/app/channels','/app/listing-reviews','/app/recovery','/app/recovery/setup','/app/signin'])
const AGENT_COMMANDS=['calendar.prepare','turnover.prepare','statement.prepare']
async function execute(request:Request,env:Bindings,who:Actor,name:string,input:Record<string,unknown>){
 if(name.startsWith('tax.workpaper.'))return workpaperCommand(env.DB,who,name,input)
 if(name==='rentalOwner.perform')name='rentalOwner.'+String(input.action??'')
 await commandScope(env.DB,who,name,input)
 if(name.startsWith('rentalOwner.'))return ownerAction(env,who.email,name.slice('rentalOwner.'.length),input,who)
 if(who.isAgent)need(AGENT_COMMANDS.includes(name),'Agents may only prepare drafts. Human approval is required.',403)
 if(name.startsWith('listing.'))return listingCommand(env.DB,who,name,input)
 if(name==='question.ask')return answerQuestion(env.DB,{actor:who},input)
 if(name==='reservationApi.issue'||name==='reservationApi.revoke')return reservationApiCredentialCommand(env.DB,who,name,input)
 if(name.startsWith('agent.')||name==='member.invite')return credentialCommand(request,env,who,name,input)
 if(name.startsWith('import.'))return importHistory(env.DB,who,name,input,()=>importCommand(env.DB,who,name,input))
 const result=name.startsWith('qbo.')?await qboCommand(env,who,name,input):name.startsWith('quote.')?await staffQuoteCommand(env,who,name,input):name.startsWith('channelAgent.')?await channelAgentCommand(env,who,name,input):name.startsWith('promotion.')?await promotionCommand(env,who,name,input):name.startsWith('restore.')?await restoreCommand(env,who,name,input):name==='provider.sharing'?await sharingCommand(env,who,input):name.startsWith('tax.')?await taxCommand(env,who,name,input):name==='recovery.wording'||name==='recovery.ai.test'?await recoveryWording(env,who,name,input):name==='books.export.prepare'?await quickBooksCommand(env,who,input):name.startsWith('books.')?await booksCommand(env,who,name,input):name.startsWith('payout.')?await financeImport(env,who,name,input):name==='statement.deliver'?await resendStatement(env,who,input):name.startsWith('direct.')?await directCommand(env,who,name,input):name.startsWith('channel.')?await channelCommand(env,who,name,input):name.startsWith('message.')||name.startsWith('inbox.')||name.startsWith('thread.')?await inboxCommand(env,who,name,input):lockReadinessAction(name)?await backupEntryCommand(env,who,name,input):await command(env.DB,who,name,input)
 if(name==='privacy.review'||name==='privacy.hold.read'||name.startsWith('direct.chargeback.')||isPayoutBatchPreview(name,input))return result
 await settle(env);return result
}
async function renderCabinApp(env:Bindings,state:any,path:string,extras:Extras){
 if(path==='/app/people')extras.reservationApiCredentials=await reservationApiCredentials(env.DB,state.actor)
 return renderApp(state,path,extras)
}
/** Photo forms save through the command API in the browser, then return here with ?done=NAME: say what was saved and where it shows. */
function savedMessage(name:string|null,who:Actor,state:any,record:string|null){
 if(name==='direct.pricing.observe')return 'Public price observation saved.'
 if(name==='direct.pricing.assign')return 'Rate follow-up assigned.'
 if(name==='task.raise')return who.role==='cleaner'?'Reported. It is saved on this job below, and your manager sees it under Maintenance.':'Maintenance task added. It is listed under Maintenance with its photos.'
 if(name==='turnover.complete')return readyMessage(state,record)
 if(name==='task.close')return 'Task closed. The fix and its photos are kept on the task.'
 return undefined
}
function actionMessage(name:string,result:any,local:boolean,state:any){
 if(name===approveGapAction)return 'Gap-night offer saved as an unsent draft under Promotions and paid stay offers.'
 if(name==='direct.chargeback.open')return 'Case opened. Review the saved evidence and response deadline below.'
 if(name==='direct.chargeback.revise')return result.status==='draft'?'Draft saved. Review the evidence and deadline before approval.':'The approved packet is current.'
 if(name==='direct.chargeback.approve')return 'Packet approved. Download this revision below for manual submission.'
 if(name==='hostReview.configure')return 'Host review template approved. Its preparation settings are saved.'
 if(name==='hostReview.pause')return 'Host review preparation paused for this stay.'
 if(name==='hostReview.resume')return 'Host review preparation resumed for this stay.'
 if(name==='hostReview.edit')return 'Host review draft saved.'
 if(name==='hostReview.reviewed')return 'Your Airbnb review was recorded in Cabin.'
 if(name.startsWith('financeCase.'))return 'Financial case updated. Review its source records, missing evidence and exact correction below; no funds were sent.'
 if(name==='question.investigate')return 'Investigation approved and assigned. Open the task below to follow its outcome.'
 if(name==='direct.planner.upload')return 'Rate draft saved. Review the source and nightly rates before publishing.'
 if(name==='direct.planner.publish')return 'Nightly rates published for new direct quotes.'
 if(name==='privacy.review')return 'Erasure review saved. Read the exact retention holds and external deletion steps before confirming below.'
 if(name==='privacy.erase')return `Local erasure completed. Receipt ${result.receiptId} lists retained records and external deletion steps under Properties & people.`
 if(name==='restore.review')return 'Restored records reviewed. Reconnect each provider separately; historical effects stay retired.'
 if(name==='restore.booking')return 'Reservation service restarted with fresh access. Historical payment operations stay in Stripe.'
 if(name==='provider.sharing')return result.enabled?'Provider sharing reconnected after your review.':'Provider sharing disconnected. New provider requests are stopped.'
 if(name===reportLockFailure)return 'Lock failure recorded. Follow the assigned repair and approve backup entry for this stay below.'
 if(name===approveBackupEntry)return 'Backup entry approved for this stay.'
 if(name.startsWith('readiness.'))return 'Readiness evidence saved. Review the current arrival status below.'
 if(name==='issue.resolveFeedback')return 'Post-stay resolution recorded.'
 if(name.startsWith('issue.'))return 'Guest issue updated. Review its assigned host, field evidence and guest follow-up below.'
 if(name==='recovery.ai.test')return result.message
 if(name==='recovery.wording')return 'Wording drafted. Review this exact revision before approval.'
 if(name==='recovery.open')return 'Recovery case opened. Review and propose the next action below.'
 if(name==='recovery.close')return 'Readiness checked. The guest confirms the home and access on their stay page, then a person records the follow-up check.'
 if(name==='recovery.recurrence')return result.status==='closed'?'Guest confirmation and follow-up verified. Recovery closed.':'Follow-up recorded. Resolve the remaining evidence before closing.'
 if(name==='message.reconcile')return 'Provider outcome recorded. Accepted attempts are not resent; a confirmed absent effect still requires an explicit retry.'
 if(name==='recovery.approve'&&result.status==='escalated')return 'Alternative remains escalated for source reconciliation. The reservation, access and owner balance were not changed.'
 if(name==='recovery.approve'&&state.turnovers.find((t:any)=>t.id===result.turnoverId)?.status==='unassigned')return 'Recovery approved. The replacement cleaner has an offer and must accept after capacity and travel checks. The guest update and owner adjustment are recorded.'
 if(name==='recovery.approve')return 'Approved and applied. The replacement cleaner is assigned and emailed, the guest has a new door code and the update, and the owner adjustment is frozen.'
 if(name==='recovery.reject')return 'Proposal rejected. Nothing was applied; the case is open for a new plan.'
 if(name==='recovery.plan'||name==='recovery.propose')return result.status==='escalated'?'No backup cleaner is free in this window. The case needs the owner.':result.status==='active'?'Applied within the owner’s limits.':'Plan drafted. Review the replacement, credit and guest message, then approve or reject.'
 if(name==='import.provider.preview')return 'Preview ready. No listings, reservations or balances have been imported.'
 if(name==='import.provider.apply')return 'Imported. Review the source and Cabin totals before signing off.'
 if(name==='import.provider.signoff')return 'Cutover signed off. Your totals and explanations are recorded.'
 if(name==='import.provider.undo')return 'Move-in undone. Imported listings, stays, guests, balances and calendar links were removed.'
 if(name==='privacy.erase'&&result.reservations)return `Guest operational identity erased from ${result.reservations} reservation${result.reservations===1?'':'s'}. History keeps anonymous action references.`
 if(name.startsWith('qbo.'))return 'QuickBooks operation saved. Review the connection, mapping and batch status below.'
 if(name==='books.export.prepare')return 'QuickBooks files ready. Download the CSV or IIF file below and import it into QuickBooks.'
 if(name.endsWith('.prepare'))return 'Draft prepared. Review this revision before approval.'
 if(name==='payout.import'||name==='payout.stripe')return `${result.imported.length} payout lines imported; ${result.matched} matched to stays. ${result.duplicates.length} already imported lines skipped.`
 if(name==='statement.approve')return 'Statement approved and frozen. Owner email delivery status is shown below.'
 if(name==='statement.deliver')return 'Owner email requested. Check delivery status below.'
 if(name==='tax.report.handoff')return 'Manual handoff recorded. Add the authority’s acknowledgement when it arrives.'
 if(name==='turnover.complete')return readyMessage(state,result.id)
 if(name==='turnover.checkout')return 'Check-out recorded.'
 if(name==='turnover.accept')return 'Accepted. Your current window, instructions and door code are shown below.'
 if(name==='turnover.decline')return 'Response saved. Cabin is asking eligible backups and your manager sees any work still at risk.'
 if(name==='turnover.offers')return 'Offers reopened. Eligible cleaners are emailed; the first eligible acceptance gets this job.'
 if(name==='cleaner.capacity')return 'Capacity and home base saved. Open assignments are checked against them.'
 if(name==='home.drive')return 'Drive time saved for these addresses. Changed addresses require a new drive time.'
 if(name==='turnover.assign'&&result.status==='unassigned')return 'Offer sent. The cleaner must accept before being assigned or receiving door access.'
 if(name==='turnover.assign')return 'Assigned. The cleaner is emailed the window, address and door code.'
 if(name==='turnover.approve')return 'Approved and assigned. The cleaner is emailed the window, address and door code.'
 if(name==='portal.guide')return `Guest guide saved as version ${result.version}. Stay pages show it from now on.`
 if(name==='portal.link.rotate')return 'Guest link replaced. The old link no longer works; the new link is on the stay’s turnover and goes out in the next guest message.'
 if(name==='home.settings')return 'Turnover settings saved. Unfinished jobs now use this checklist and photo requirement.'
 if(name==='task.raise')return result.assigneeId?'Maintenance task added and its assignee emailed.':'Maintenance task added. Choose who fixes it.'
 if(name==='task.assign')return 'Task assigned and emailed.'
 if(name==='task.close')return 'Task closed.'
 if(name==='reservation.create'&&result.autoAssignedRoom)return `Reservation saved in ${propertyName(state,result.propertyId)}.`
 if(name==='reservation.request')return result.status==='declined'?`Request declined: ${result.reason}.`:result.kind==='block'?'Nights blocked on every channel.':'Request accepted. These nights now close on every channel.'
 if(name==='channel.connect'||name==='channel.update'||name==='channel.sync'){
  if(result.reason==='in_progress')return 'Calendar sync is already in progress.'
  if(result.deferred)return 'Calendar sync is waiting for the channel’s retry time.'
  return result.connection.status==='ok'?`Synced: ${result.changes} change${result.changes===1?'':'s'}.`:`Sync failed: ${result.connection.error}`
 }
 if(name==='reservation.move')return 'Stay moved. Its turnover, door codes and scheduled messages moved with it.'
 if(name==='message.arrival.approve')return 'Early check-in approved. The guest access window and cleaner window changed; guest mail status is in the thread.'
 if(name==='inbox.reply.policy')return 'Reply authority and approved sources saved.'
 if(name==='inbox.team.set')return 'Team setting saved. Routing and deadlines apply to guest messages that arrive from now on.'
 if(name==='thread.note')return 'Private note saved. It is never sent to the guest.'
 if(name==='thread.accept')return 'You are accountable for this thread. Escalation stopped.'
 if(name==='thread.claim')return 'Others are told you are replying.'
 if(name==='thread.handover')return 'Handed over with the reservation, open tasks and promises. The next person was notified and must accept it.'
 if(name==='thread.template')return 'A draft from the template waits in the thread. Edit it, then send.'
 if(name==='message.send')return 'Approved exactly as written. The thread shows when it went out, or why it could not.'
 if(name==='message.compose')return 'Sending. The thread shows when it went out, or why it could not.'
 if(name==='message.discard')return 'Draft discarded. Nothing was sent.'
 if(name==='message.retry')return 'Sending again.'
 if(name==='member.invite'){
  if(result.delivery==='accepted')return 'Sign-in invitation sent. Ask your teammate to check their email.'
  if(result.delivery==='uncertain')return 'Email delivery could not be confirmed.'
  return 'Sign-in invitation prepared. This environment does not send email.'
 }
 if(name==='reservationApi.issue')return 'Reservation API credential issued.'
 if(name==='reservationApi.revoke')return 'Reservation API credential revoked.'
 if(name.startsWith('direct.stripe.')&&result.message)return result.message
 if(name==='inbox.address')return result.address?(local?`Saved ${result.address}. This local Cabin cannot receive internet mail: use Try a guest email here, and guest email arrives at this address once Cabin is hosted and Email Routing sends it to Cabin’s Worker.`:`Saved. Guest email sent to ${result.address} arrives here once Email Routing sends that address to Cabin’s Worker.`):'Inbox address removed.'
 if(name==='inbox.schedule')return 'Scheduled messages saved. Every upcoming stay follows them.'
 if(name==='inbox.ai.save')return 'AI key saved. New guest messages get an AI draft.'
 if(name==='inbox.ai.remove')return 'AI key removed. Drafts come from templates.'
 if(name==='inbox.ai.test')return result.message
 if(name==='inbox.try')return 'Received: it is in the sender’s thread with a drafted reply.'
 if(name==='export.publish')return 'Export links ready. Paste each one into its channel; older links stop working.'
 return 'Saved.'
}
async function inputBody(request:Request):Promise<Record<string,unknown>>{
 const bytes=await bodyBytes(request),type=request.headers.get('content-type')??'';let input:Record<string,unknown>
 const weekdayFields=['checkInWeekdays','checkoutWeekdays']
 if(type.toLowerCase().includes('application/json')){let value:unknown;try{value=JSON.parse(new TextDecoder().decode(bytes))}catch{fail('Invalid JSON')};need(value&&typeof value==='object'&&!Array.isArray(value),'Expected a JSON object');return value as Record<string,unknown>}
 if(type.includes('multipart/form-data')){
  const form=await new Response(bytes,{headers:{'content-type':type}}).formData();input={}
  if(form.has('rateFile')){
   const file=form.get('rateFile')
   need(file instanceof File&&file.size>0&&file.size<=rateFileLimit&&form.getAll('rateFile').length===1,'Choose one rate CSV up to 64 KB')
   need(!['csv','fileName','payoutFile'].some(key=>form.has(key)),'Submit the rate CSV in the rate file field only')
   input.fileName=file.name
   const data=await file.arrayBuffer()
   try{input.csv=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data)}catch{fail('Save the rate file as a UTF-8 CSV')}
  }
  for(const key of new Set(form.keys())){const value=form.get(key)
   if(key==='rateFile')continue
   if(key==='sourceFiles'){const files=[];for(const file of form.getAll(key)){if(file===''||(file instanceof File&&!file.name&&!file.size))continue;need(file instanceof File&&file.size>0&&file.size<=2_000_000,'Choose export files up to 2 MB');files.push({name:file.name,text:await file.text()})}input.files=files}
   else if(key==='payoutFile'){need(value instanceof File&&value.size>0&&value.size<=2_000_000,'Choose a payout CSV up to 2 MB');input.csv=await value.text()}
   else if(key==='guideFile'){need(value instanceof File&&value.size>0&&value.size<=1_000_000,'Choose a guide file up to 1 MB');const bytes=new Uint8Array(await value.arrayBuffer());let binary='';for(const b of bytes)binary+=String.fromCharCode(b);input.guideFile={name:value.name,mimeType:value.type,base64:btoa(binary)}}
   else if(key==='photoFiles'){const photos=[];for(const file of form.getAll(key)){if(!(file instanceof File)||!file.size)continue;need(file.size<=256_000,'Use photos up to 256 KB each');const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(const b of bytes)binary+=String.fromCharCode(b);photos.push({photo:btoa(binary),mimeType:file.type})}input.photos=photos}
   else{need(!(value instanceof File),'Upload photos with the photo field');input[key]=form.getAll(key).length>1?form.getAll(key):value}
  }
 }else if(type.includes('application/x-www-form-urlencoded')){const form=new URLSearchParams(new TextDecoder().decode(bytes));input=Object.fromEntries(form);for(const key of ['actions','providers','propertyIds','vendorIds','inventoryUnits'])if(form.has(key))input[key]=form.getAll(key);if(form.has('cleanerIds'))input.cleanerIds=form.getAll('cleanerIds').filter(Boolean);if(form.has('approvedCleanerIds'))input.approvedCleanerIds=form.getAll('approvedCleanerIds').filter(Boolean);if(form.has('expenseDescription')){input.expenseDescription=form.getAll('expenseDescription');input.expenseAmount=form.getAll('expenseAmount')}if(form.has('lineDescription')){input.lineDescription=form.getAll('lineDescription');input.lineAmount=form.getAll('lineAmount')}
  for(const key of weekdayFields)if(form.has(key))input[key]=form.getAll(key)
 }
 else return fail('Use JSON, a form, or a photo upload',415)
 for(const key of weekdayFields)if(key in input){
  const values=input[key]
  input[key]=(Array.isArray(values)?values:[values]).filter(Boolean)
 }
 if(input.dispatchEnabled==='on')input.dispatch={templateName:input.dispatchTemplateName,instructions:input.dispatchInstructions,durationMinutes:Number(input.dispatchDurationMinutes),rateCents:Math.round(Number(input.dispatchRateDollars)*100),startOffsetMinutes:Number(input.dispatchStartOffsetMinutes),finishBeforeMinutes:Number(input.dispatchFinishBeforeMinutes),approvedCleanerIds:Array.isArray(input.approvedCleanerIds)?input.approvedCleanerIds:[input.approvedCleanerIds].filter(Boolean),offerCount:Number(input.dispatchOfferCount),responseMinutes:Number(input.dispatchResponseMinutes),reminderMinutes:Number(input.dispatchReminderMinutes),escalationMinutes:Number(input.dispatchEscalationMinutes)}
 if('commissionPercent' in input){const amount=String(input.commissionPercent);need(/^\d+(?:\.\d{1,2})?$/.test(amount),'Enter a commission percentage with at most two decimal places');input.commissionBps=Math.round(Number(amount)*100);delete input.commissionPercent}
 for(const key of ['commissionBps','managementFeeCents'])if(key in input&&input[key]!=='')input[key]=Number(input[key]);else if(input[key]==='')delete input[key]
 if(typeof input.revision==='string'&&/^\d+$/.test(input.revision))input.revision=Number(input.revision)
 if('active'in input)input.active=input.active==='true'||input.active==='on'||input.active==='1'
 for(const key of ['checklist','checks'])if(typeof input[key]==='string'){
  const value=(input[key] as string).trim();if(value.startsWith('[')){try{input[key]=JSON.parse(value)}catch{fail(`Invalid ${key}`)}}else input[key]=value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean)
 }
 if(Array.isArray(input.lineDescription)){const amounts=input.lineAmount;need(Array.isArray(amounts)&&amounts.length===input.lineDescription.length,'Enter an amount for every statement line');input.lines=input.lineDescription.map((description,i)=>{const amount=String(amounts[i]).trim();need(/^-?[0-9]+(?:\.[0-9]{1,2})?$/.test(amount),'Use a USD amount with at most two decimal places');const [whole,fraction='']=amount.replace('-','').split('.');const amountCents=(Number(whole)*100+Number(fraction.padEnd(2,'0')))*(amount.startsWith('-')?-1:1);need(Number.isSafeInteger(amountCents),'Amount is too large');return {description,amountCents}});delete input.lineDescription;delete input.lineAmount}
 if(Array.isArray(input.expenseDescription)){const amounts=input.expenseAmount;need(Array.isArray(amounts)&&amounts.length===input.expenseDescription.length,'Enter an amount for every expense');input.expenses=input.expenseDescription.flatMap((description,i)=>{const amount=String(amounts[i]).trim();if(!String(description).trim()&&!amount)return [];need(/^[0-9]+(?:\.[0-9]{1,2})?$/.test(amount),'Use a positive USD expense with at most two decimal places');const [whole,fraction='']=amount.split('.');return [{description,amountCents:Number(whole)*100+Number(fraction.padEnd(2,'0'))}]});delete input.expenseDescription;delete input.expenseAmount}
 if(typeof input.agreementIds==='string'){try{input.agreementIds=JSON.parse(input.agreementIds)}catch{fail('Agreement IDs must be an array')}}
 if(typeof input.lines==='string'){try{input.lines=JSON.parse(input.lines)}catch{fail('Statement lines must be a JSON array')}}
 return input
}
async function reservationPayments(env:Bindings,actor:Actor,reservation:string,notice:{name?:string;result?:any;error?:string;status?:number;chargebackForm?:ChargebackForm}={}) {
 const state=await snapshot(env,actor)
 const booking=state.bookings.find((b:{id:string})=>b.id===reservation)
 const chargebacks=await chargebackCases(env.DB,actor,booking)
 const page=await renderApp(state,'/app/direct',{reservation,chargebacks,chargebackForm:notice.chargebackForm,error:notice.error,message:notice.name?actionMessage(notice.name,notice.result,env.AUTH_LOCAL==='true',state):undefined})
 return notice.status&&page.ok?new Response(page.body,{status:notice.status,headers:page.headers}):page
}
/** The owner's sign-in settings, read through Base's own JSON answer for this session. */
async function signInSettings(request:Request,env:Bindings){
 const headers=new Headers(request.headers);headers.set('accept','application/json')
 const r=await authResponse(new Request(new URL('/auth/settings/identity',request.url),{headers}),env)
 return r?.ok?await r.json() as {idpSignIn?:boolean}:null
}
async function renderListings(env: Bindings, actor: Actor, home: string | null, notice: { message?: string; error?: string } = {}) {
 const listingReview = await listingPage(env.DB, actor, home)
 return renderApp(await snapshot(env, actor), '/app/listing-reviews', { ...notice, listingReview })
}
async function renderWorkpapers(env:Bindings,who:Actor,params:URLSearchParams,error?:string,workpaperForm?:WorkpaperForm){
 requireWorkpapers(who)
 await assertLive(env.DB,who)
 const data=await load(env.DB)
 const workpapers=await readWorkpapers(env.DB,who,params.get('year'),data)
 const state=await snapshot(env,who,{data,balanceBookingIds:[]})
 return renderApp(state,workpaperPage,{workpapers,error,workpaperForm})
}
export async function cabinResponse(request:Request,original:Bindings):Promise<Response|null>{
 const url=new URL(request.url),path=url.pathname
 if(path.startsWith('/offers/'))return promotionGuestResponse(request,runtimeBindings(original))
 const preferences=await lifecyclePreferences(request,runtimeBindings(original));if(preferences)return preferences
 if(path==='/owners'||path.startsWith('/owners/'))return ownersResponse(request,original)
 if(path==='/book'||path.startsWith('/book/'))return bookingResponse(request,runtimeBindings(original))
 if(path.startsWith('/ical/'))return icalExportResponse(request,runtimeBindings(original))
 if(path.startsWith('/stay/'))return guestStayResponse(request,runtimeBindings(original))
 if(path.startsWith('/stay-feedback/'))return stayFeedbackResponse(request,runtimeBindings(original))
 if(path==='/inbound/sms')return smsResponse(request,runtimeBindings(original))
 if(!path.startsWith('/api/cabin/')&&path!=='/app'&&!path.startsWith('/app/'))return null
 const env=runtimeBindings(original),isAgent=path.startsWith('/api/cabin/agent/'),[returnPath,returnQuery='']=(url.searchParams.get('returnTo')??'').split('?'),back=pages.has(returnPath)?returnPath:'/app',returnParams=new URLSearchParams(returnQuery),thread=returnParams.get('thread')??url.searchParams.get('thread');const from=back==='/app/readiness'?returnParams.get('from'):null;let who:Actor|undefined,questionInput:Record<string,unknown>|undefined,chargebackForm:ChargebackForm|undefined,workpaperForm:WorkpaperForm|undefined
 try{
  need(url.origin===env.AUTH_ORIGIN&&(!request.headers.has('host')||request.headers.get('host')===url.host),'Wrong application origin',403)
  need(request.method==='GET'||request.method==='POST','Method not allowed',405)
  // Origin is the CSRF boundary for ambient human sessions, including all
  // urlencoded and multipart forms. Bearer routes never accept a session alone.
  if(path==='/api/cabin/channel-agent/runner'){need(request.method==='POST','POST required',405);return json(await runnerOperation(env,request,await inputBody(request)))}
  if(path===reservationApiPath||path.startsWith(reservationApiPath+'/')){
   who=await reservationApiActor(env.DB,request)
   const result=await reservationApi(request,env.DB,who,url,()=>inputBody(request))
   return Response.json(result.value,{status:result.status,headers:result.location?{...headers,location:result.location}:headers})
  }
  if(request.method==='POST'&&!isAgent)need(request.headers.get('origin')===env.AUTH_ORIGIN&&request.headers.get('sec-fetch-site')!=='cross-site','Cross-site request refused',403)
  who=await principal(request,env,isAgent)
  if((path==='/app'||path==='/app/rental-owner'||path.startsWith('/app/rental-owner/'))&&who.scope?.pmsRole==='rental_owner')return rentalOwnerResponse(request,env,who)
  if(request.method==='GET'&&path==='/app'&&workspace.startPage&&hasAction(who,'operations:read'))return new Response(null,{status:303,headers:{...headers,location:'/app/'+workspace.startPage}})
  if(path==='/app'&&who.scope&&who.scope.pmsRole!=='rental_owner'){const first=[['calendar:read','calendar'],['inbox:read','inbox'],['reports:read','reports'],['operations:read','maintenance'],['finance:read','statements'],['reservations:read','reservations'],['listing:read','listing-reviews']].find(([action])=>hasAction(who!,action));if(first||canReadWorkpapers(who))return new Response(null,{status:303,headers:{...headers,location:first?'/app/'+first[1]:workpaperPage}})}
  if(path==='/api/cabin/qbo/callback'&&request.method==='GET'){await qboCallback(env,who,url);return new Response(null,{status:303,headers:{...headers,location:'/app/books'}})}
  if(path==='/api/cabin/qbo/state'&&request.method==='GET'){await import('./finance/qbo/store').then(m=>m.requireOwner(env.DB,who!));return json(await qboState(env,who))}
  if(request.method==='GET'){
   if(path==='/app/listing-reviews')return await renderListings(env,who,url.searchParams.get('home'))
   const listingFile=path.match(/^\/api\/cabin\/listing-reviews\/([\w-]+)\/([\w-]+)\/(airbnb|vrbo|booking\.com)\.json$/)
   if(listingFile){
    const [,propertyId,revision,channel]=listingFile
    const update=await listingDownload(env.DB,who,propertyId,revision,channel)
    return Response.json(update,{headers:{...headers,'content-disposition':`attachment; filename="cabin-listing-${channel}-${revision}.json"`}})
   }
   const listingImage=path.match(/^\/api\/cabin\/listing-reviews\/([\w-]+)\/([\w-]+)\/photos\/([\w-]+)$/)
   if(listingImage){
    const [,propertyId,revision,photoId]=listingImage
    const image=await listingPhoto(env.DB,who,propertyId,revision,photoId)
    return new Response(image.bytes,{headers:{...headers,'content-type':image.mimeType,'content-security-policy':"default-src 'none'; sandbox"}})
   }
   if(path===workpaperPage)return await renderWorkpapers(env,who,url.searchParams)
   const workpaper=path.match(/^\/api\/cabin\/workpapers\/([\w-]+)\.csv$/)
   if(workpaper){
    const file=await downloadWorkpaper(env.DB,who,workpaper[1])
    return new Response(file.csv,{headers:{...headers,'content-type':'text/csv; charset=utf-8','content-disposition':`attachment; filename="cabin-1099-${file.year}-${workpaper[1]}.csv"`}})
   }
   await readScope(env.DB,who,url)
   if(who.role==='owner'&&!who.isAgent&&(path==='/app/channels'||path==='/api/cabin/state'))await sweepClosureExceptions(env.DB)
   const attachment=path.match(/^\/api\/cabin\/inbox\/attachments\/([\w-]+)$/)
   if(attachment){
    const file=await downloadMessageAttachment(env.DB,who,attachment[1])
    return new Response(file.bytes,{headers:{...headers,'content-type':file.mimeType,'content-disposition':file.disposition,'content-security-policy':"default-src 'none'; sandbox"}})
   }
   const chargeback=path.match(chargebackPath)
   if(chargeback)return await chargebackDownload(env.DB,who,chargeback[1],chargeback[2],chargeback[4])
   if(path==='/api/cabin/properties.csv'){
    const {properties}=await snapshot(env,who)
    return new Response(propertyRegisterCsv(filterProperties(properties,propertyQuery(url.searchParams))),{
     headers:{...headers,'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="cabin-properties.csv"'},
    })
   }
   if(path==='/app/owners/preview'){manager(who);const state=await snapshot(env,who),home=state.properties.find(p=>p.id===url.searchParams.get('property'));need(home,'Home not found',404);return portalPage(await portalState(env,home.ownerEmail),true)}
   const preview=path.match(/^\/api\/cabin\/promotions\/([\w-]+)\/preview$/)
   if(preview){manager(who);need(!who.isAgent,'Human access required',403);const row=(await promotionRows<PromotionOffer>(env.DB,'promotionOffers')).find(o=>o.id===preview[1]);need(row&&!row.restorePaused,'Offer not found',404);const token=await unseal(env.SESSION_SECRET,'promotion-offer',row.tokenSealed);need(token,'Offer link unavailable',410);await record(env.DB,who,'human.promotion.link',{kind:'promotionOffers',id:row.id,propertyId:row.propertyId,bookingId:row.bookingId,result:'released'});await assertLive(env.DB,who);return new Response(null,{status:303,headers:{...headers,location:'/offers/'+token}})}
   const tax=path.match(/^\/api\/cabin\/taxes\/([\w-]+)(?:\/packets\/([\w-]+))?\.json$/)
   if(tax){
    const [,reviewId,jurisdictionId]=tax,filename='cabin-tax-'+reviewId+(jurisdictionId?'-'+jurisdictionId:'')+'.json'
    return new Response(await taxExport(env.DB,who,reviewId,jurisdictionId),{headers:{...headers,'content-type':'application/json; charset=utf-8','content-disposition':`attachment; filename="${filename}"`}})
   }
   const books=path.match(/^\/api\/cabin\/books\/([\w-]+)\.(csv|iif)$/)
   if(books)return new Response(await exportBooks(env.DB,who,books[1],books[2] as 'csv'|'iif'),{headers:{...headers,'content-type':'text/plain; charset=utf-8','content-disposition':`attachment; filename="cabin-books-${books[1]}.${books[2]}"`}})
   if(path==='/api/cabin/channel-agent/evidence')return new Response(await evidence(env,who,url.searchParams.get('id')??'',url.searchParams.get('side')??''),{headers:{...headers,'content-type':'image/png','content-security-policy':"default-src 'none'; sandbox"}})
   const quoteLink=path.match(/^\/api\/cabin\/quotes\/([\w-]+)\/link$/)
   if(quoteLink){manager(who);need(!who.isAgent,'Human access required',403);const row=(await load(env.DB)).staffQuotes.find(r=>r.id===quoteLink[1]);need(row&&row.status==='issued','Quote is unavailable',404);const token=await unseal(env.SESSION_SECRET,'staff-quote',row.tokenSealed);need(token,'Quote is unavailable',410);await assertLive(env.DB,who);return new Response(null,{status:303,headers:{...headers,location:'/book/quote/'+token}})}
   if(path==='/api/cabin/activity')return json(await history(env.DB,who,url.searchParams))
   if(path==='/api/cabin/activity.jsonl'){manager(who);need(!who.isAgent,'Human access required',403);await assertLive(env.DB,who);return new Response(exportHistory(env.DB,who,url.searchParams),{headers:{...headers,'content-type':'application/x-ndjson; charset=utf-8','content-disposition':'attachment; filename="cabin-activity.jsonl"'}})}
   if(path==='/api/cabin/ledger.csv'){manager(who);need(!who.isAgent,'Human access required',403);const ledger=await ledgerState(env.DB,who);const rows=[['Journal','Entity','Property','Owner reference','Reservation','Effective','Posted','Actor','Source type','Source','Revision','Reversal','Correction','Account','Debit USD cents','Credit USD cents'],...ledger.journals.flatMap(j=>j.lines.map(l=>[j.id,j.legalEntity,j.propertyId,j.ownerKey,j.bookingId,j.effectiveDate,j.postedAt,j.actorId,j.sourceType,j.sourceId,j.sourceRevision,j.reversalOf??'',j.correctionOf??'',l.account,l.debitCents,l.creditCents]))];return new Response(rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),{headers:{...headers,'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="cabin-ledger.csv"'}})}
   if(path==='/api/cabin/maintenance.csv'){
    manager(who);need(!who.isAgent,'Human access required',403)
    const state=await snapshot(env,who),tasks=filterTasks(state.tasks,url.searchParams.get('category'))
    return new Response(maintenanceCsv(tasks,state.properties),{headers:{...headers,'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="maintenance.csv"'}})
   }
   if(path==='/api/cabin/report-sharing.json')return json(await reportSharingState(env.DB,who))
   const artifact=path.match(/^\/api\/cabin\/report-artifacts\/([\w-]+)$/)
   if(artifact){const file=await downloadReportArtifact(env.DB,who,artifact[1]);return new Response(file.content,{headers:{...headers,'content-type':file.contentType,'content-disposition':`attachment; filename="${file.filename}"`}})}
   if(path==='/api/cabin/reports.json'||path==='/api/cabin/reports.csv'){const report=await readReport(env.DB,who,url.searchParams);return path.endsWith('.json')?json(report):new Response(reportCsv(report),{headers:{...headers,'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="cabin-report.csv"'}})}
   if(path==='/app/direct'&&url.searchParams.has('reservation'))return await reservationPayments(env,who,url.searchParams.get('reservation')!)
   if(pages.has(path)){const pagePath=path==='/app'&&who.role!=='cleaner'?'/app/calendar':path,page=['/app/calendar','/app/inbox','/app/reports'].includes(pagePath)?await readPageData(env.DB,who,pagePath,url):undefined,state={...await snapshot(env,who,page,path==='/app/direct'),...(page?Object.fromEntries(Object.entries(page).filter(([key])=>key!=='data')):{})},identity=path==='/app/signin'?await signInSettings(request,original):undefined;return renderCabinApp(env,state,path,{identity,rateComparison:path==='/app/direct/rates'?await readRateComparison(env.DB,who,url.searchParams):undefined,reportSharing:path==='/app/reports'?await reportSharingState(env.DB,who):undefined,report:path==='/app/reports'?await readReport(env.DB,who,url.searchParams):undefined,activity:path==='/app/activity'?await history(env.DB,who,url.searchParams):undefined,activityParams:url.searchParams,taskCategory:url.searchParams.get('category'),propertyQuery:propertyQuery(url.searchParams),from:url.searchParams.get('from'),days:url.searchParams.get('days'),home:url.searchParams.get('home'),channel:url.searchParams.get('channel'),reservation:url.searchParams.get('reservation'),request:url.searchParams.get('request'),thread,message:savedMessage(url.searchParams.get('done'),who,state,url.searchParams.get('record'))})}
   if(path==='/api/cabin/access'){need(!who.isAgent,'A human access grant is required',403);const data=await snapshot(env,who);await record(env.DB,who,'human.access.read',{kind:'codes',result:'requested'});await assertLive(env.DB,who);return json(accessDetails(data))}
   if(path==='/api/cabin/state'||path==='/api/cabin/agent/context')return json(ordinaryState(await snapshot(env,who)))
   if(path.startsWith('/api/cabin/privacy/'))return await privacyDownload(env.DB,who,path)??json({error:'Not found'},404)
   const agreement=path.match(/^\/api\/cabin\/direct\/stays\/([\w-]+)\/agreement$/)
   if(agreement){manager(who);await assertLive(env.DB,who);const s=await stay(env.DB,agreement[1]),a=agreementOf(await load(env.DB),s.bookingId);if(a){const version=url.searchParams.get('version'),d=version?a.documents.find(d=>d.id===version):[...a.documents].reverse().find(d=>d.signature);need(d,'Signed document not found',404);return documentDownload(a,d)}return signedAgreement(s)}
   const rental=path.match(/^\/api\/cabin\/agreements\/([\w-]+)\/([\w-]+)$/)
   if(rental){manager(who);await assertLive(env.DB,who);const a=(await load(env.DB)).rentalAgreements.find(a=>a.id===rental[1]),d=a?.documents.find(d=>d.id===rental[2]);need(a&&d,'Agreement not found',404);await assertLive(env.DB,who);return documentDownload(a,d)}
   const pdf=path.match(/^\/api\/cabin\/statements\/([\w-]+)\.pdf$/)
   if(pdf){const {statementPdf}=await import('./archive/statement-pdf');return new Response(new Uint8Array(await statementPdf(await approvedStatement(env.DB,who,pdf[1]))).buffer,{headers:{...headers,'content-type':'application/pdf','content-disposition':`attachment; filename="cabin-statement-${pdf[1]}.pdf"`}})}
   const csv=path.match(/^\/api\/cabin\/statements\/([\w-]+)\.csv$/)
   if(csv)return new Response(await statementCsv(env.DB,who,csv[1]),{headers:{...headers,'content-type':'text/csv; charset=utf-8','content-disposition':`attachment; filename="cabin-statement-${csv[1]}.csv"`}})
   const photo=path.match(/^\/api\/cabin\/turnovers\/([\w-]+)\/photo$/),direct=path.match(/^\/api\/cabin\/photos\/([\w-]+)$/)
   if(photo||direct){const saved=await turnoverPhoto(env.DB,who,(photo??direct)![1],!!direct);return new Response(saved.bytes,{headers:{...headers,'content-type':saved.mimeType,'content-disposition':'inline','content-security-policy':"default-src 'none'; sandbox"}})}
  }else if(path==='/app/questions'||path==='/api/cabin/questions'){
   const input=questionInput=await inputBody(request),answer=await answerQuestion(env.DB,{actor:who},input)
   if(path==='/api/cabin/questions')return json(answer)
   return renderApp(await snapshot(env,who),'/app/questions',{questionAnswer:answer})
  }else if(path==='/app/action'){
   const input=await inputBody(request),name=url.searchParams.get('name')??''
   if(name.startsWith('tax.workpaper.'))workpaperForm={name,input}
   if(name.startsWith('direct.chargeback.'))chargebackForm={name,input}
   const result=await execute(request,env,who,name,input)
   if(name==='import.provider.columns')return json(result)
   if(name.startsWith('tax.workpaper.'))return new Response(null,{status:303,headers:{...headers,location:workpaperPage+'?year='+encodeURIComponent((result as {year:string}).year)}})
   if(isPayoutBatchPreview(name,input))return renderApp(await snapshot(env,who),'/app/ledger',{payoutBatchPreview:result as PayoutBatchPreview})
   if(name==='qbo.authorize'&&(result as {url?:string}).url)return new Response(null,{status:303,headers:{...headers,location:(result as {url:string}).url}})
   if(name==='direct.stripe.test'&&(result as {url?:string}).url)return new Response(null,{status:303,headers:{...headers,location:(result as {url:string}).url}})
   if(name.startsWith('rentalOwner.'))return new Response(null,{status:303,headers:{...headers,location:'/app'}})
   if(back===workpaperPage)return await renderWorkpapers(env,who,new URLSearchParams(returnQuery))
   if(back==='/app/listing-reviews'){
    const message=name==='listing.approve'?'Listing preview approved. The channel updates are ready to download.':name==='listing.override'?'Channel description saved.':''
    return await renderListings(env,who,new URLSearchParams(returnQuery).get('home'),{message})
   }
   if(back==='/app/direct'){
    const reservation=new URLSearchParams(returnQuery).get('reservation')
    if(reservation)return await reservationPayments(env,who,reservation,{name,result})
   }
   if(back==='/app/direct/rates'&&(name==='direct.pricing.observe'||name==='direct.pricing.assign')){
    returnParams.set('done',name)
    return new Response(null,{status:303,headers:{...headers,location:back+'?'+returnParams}})
   }
   const state=await snapshot(env,who,undefined,back==='/app/direct');return renderCabinApp(env,state,back,{rateComparison:back==='/app/direct/rates'?await readRateComparison(env.DB,who,returnParams):undefined,report:back==='/app/reports'?await readReport(env.DB,who,new URLSearchParams()):undefined,reportSharing:back==='/app/reports'?await reportSharingState(env.DB,who):undefined,activity:back==='/app/activity'?await history(env.DB,who,new URLSearchParams()):undefined,message:actionMessage(name,result,env.AUTH_LOCAL==='true',state),reservationApiToken:name==='reservationApi.issue'?(result as {token:string}).token:undefined,result,thread,from})
  }else if(path==='/api/cabin/command'||path==='/api/cabin/agent/command'){
   const body=await inputBody(request);need(typeof body.name==='string'&&body.input&&typeof body.input==='object'&&!Array.isArray(body.input),'Provide a command name and input object')
   const result=await execute(request,env,who,body.name,body.input as Record<string,unknown>)
   return json({result:['agent.create','export.publish','promotion.create','channelAgent.runner.create','reservationApi.issue'].includes(body.name)?result:ordinaryOutput(result,accessSecrets(await load(env.DB)))})
  }
  return json({error:'Not found'},404)
 }catch(error){
  const status=Number((error as any)?.status)||500,message=(error as any)?.status?(error as Error).message:'Could not complete this request. Refresh and try again.'
  if(who&&request.method==='POST'){try{await assertLive(env.DB,who);await record(env.DB,who,'command.denied',{result:status===403?'denied':'refused'})}catch{}}
  if(path==='/app/action'&&status===403&&url.searchParams.get('name')?.startsWith('tax.workpaper.'))return json({error:message},403)
  if(path==='/app/questions'&&who&&request.method==='POST'){try{return await renderApp(await snapshot(env,who),path,{questionInput,error:message})}catch{/* Recheck authority rather than return a stale form. */}}
  if(path==='/app/action'&&who&&back==='/app/listing-reviews'){try{return await renderListings(env,who,new URLSearchParams(returnQuery).get('home'),{error:message})}catch{/* Recheck authority rather than return a stale form. */}}
  if(path==='/app/action'&&who&&back!=='/app/listing-reviews'&&url.searchParams.get('name')!=='import.provider.columns'){try{
   if(back===workpaperPage)return await renderWorkpapers(env,who,returnParams,message,status===400?workpaperForm:undefined)
   const reservation=returnParams.get('reservation')
   if(back==='/app/direct'&&reservation)return await reservationPayments(env,who,reservation,{error:message,status:chargebackForm?status:undefined,chargebackForm:status===400||status===409?chargebackForm:undefined})
   return await renderCabinApp(env,await snapshot(env,who,undefined,back==='/app/direct'),back,{rateComparison:back==='/app/direct/rates'?await readRateComparison(env.DB,who,returnParams):undefined,report:back==='/app/reports'?await readReport(env.DB,who,new URLSearchParams()):undefined,reportSharing:back==='/app/reports'?await reportSharingState(env.DB,who):undefined,activity:back==='/app/activity'?await history(env.DB,who,new URLSearchParams()):undefined,error:message,thread,from})}catch{/* Revocation cannot fall back to a stale page. */}}
  if(pages.has(path)&&status===401)return new Response(null,{status:303,headers:{...headers,location:'/signin?returnTo='+encodeURIComponent(path==='/app/listing-reviews'?path+url.search:path)}})
  return json({error:message},status)
 }
}
