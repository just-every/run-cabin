import { hostReviewCommand, hostReviewQueue } from './reservations/host-reviews'
import { inquiryCommand } from './reservations/inquiries'
import { financialCaseCommand } from './finance/exceptions/commands'
import { caseState } from './finance/exceptions/store'
import { caseEvidence } from './finance/exceptions/evidence'
import { bankCommand } from './finance/banking/commands'
import { isPayoutBatchPreview } from './finance/banking/payout-batch'
import { bankState } from './finance/banking/store'
import { questionCommand } from './questions/commands'
import { reportSharingCommand } from './reports/sharing'
import { projectState } from './permissions/projection'
import { hasAction, permitsProperty } from './permissions/policy'
import { canRepairLock, reportLockFailure } from './locks/backup'
import { canReadPropertyRegister } from './properties/register'
import { cabinProfile } from './profile'
import { expireQuotes } from './reservations/quotes'
import { agentState, emptyAgentState } from './channel-agent/store'
import { aiHold } from './ai-hold'
import { promotionState } from './promotions/store'
import { gapRecommendations } from './promotions/recommendations'
import { issueCommand } from './issues/commands'
import { secureAccount } from './connections/credentials'
import { paymentBalances } from './reservations/balances'
import { calendarDirect } from './pages/direct'
import { lifecycleCommand } from './reservations/commands'
import { returnCommand } from './reservations/returned'
import { allocationCommand } from './finance/allocation-commands'
import { restoreState } from './archive/review'
import { sharingState } from './connections/store'
import { verificationState } from './verification/records'
import { workOrderCommand } from './work-orders/commands'
import { managementCommand } from './properties/terms'
import { propertyProfileCommand } from './properties/profile'
import { readinessCommand } from './readiness/commands'
import { taxState } from './taxes/store'
import { ownerCommand, ownerOperationsState } from './owners/commands'
import { guestCommand } from './guests/commands'
import { guestState } from './guests/state'
import { ledgerCommand } from './ledger/commands'
import { ledgerState } from './ledger/store'
import { recoveryCommand } from './recovery/commands'
import { qboState } from './finance/qbo'
import { booksState } from './finance/books'
import { withCountedTax } from './finance/statement-tax'
import type { Bindings } from '../auth.server'
import { type Actor, type Context, type Query, type State, need, text, kinds } from './model'
import { load, assertLive, commit } from './storage'
import { peopleCommand } from './people'
import { calendarCommand } from './calendars'
import { reservationCommand } from './inventory'
import { exportCommand } from './ical-export'
import { managedInstall } from './channels'
import { turnoverCommand } from './turnovers'
import { homeCommand } from './homes'
import { portalCommand } from './portal/commands'
import { taskCommand } from './maintenance'
import { statementCommand } from './statements'
import { privacyCommand } from './privacy'
import { privacyState } from './privacy/records'
import { importJobs } from './movein'
import { directState } from './direct/admin'
import { agentKeys } from './credentials'
export type * from './model'
/** `guards` must still hold when the change commits. */
export async function command(db:D1Database,actor:Actor,name:string,input:Record<string,unknown>,guards:Query[]=[]){
 await assertLive(db,actor);need(!actor.isAgent||['calendar.prepare','turnover.prepare','statement.prepare'].includes(name),'Agents may only prepare drafts',403)
 const before=await load(db),c:Context={db,actor,before,data:structuredClone(before),queries:[...guards],now:new Date().toISOString(),entityId:null}
expireQuotes(c)
if(name.startsWith('privacy.'))return privacyCommand(c,input,name)
 if(isPayoutBatchPreview(name,input)){
  const result=await bankCommand(c,name,input)
  await assertLive(db,actor)
  return result
 }
 for(const handler of [hostReviewCommand,inquiryCommand,financialCaseCommand,bankCommand,questionCommand,reportSharingCommand,issueCommand,returnCommand,lifecycleCommand,allocationCommand,workOrderCommand,managementCommand,propertyProfileCommand,readinessCommand,ownerCommand,guestCommand,ledgerCommand,recoveryCommand,peopleCommand,portalCommand,calendarCommand,reservationCommand,exportCommand,turnoverCommand,homeCommand,taskCommand,statementCommand]){const result=await handler(c,name,input);if(result!==undefined){await commit(c,name);return result}}
 need(false,'Unknown command',404)
}
export async function snapshot(env:Bindings,actor:Actor,page?:{data:import('./model').Data;balanceBookingIds?:string[]},includeGapRecommendations=false){
 await assertLive(env.DB,actor);const data=page?.data??await load(env.DB)
 if(!page&&actor.role!=='cleaner')await withCountedTax(env.DB,data)
 if(!cabinProfile.propertyReferenceLabel||!canReadPropertyRegister(actor)){
  data.properties=data.properties.map(({registerReference:_,...p})=>p)
 }
 if(actor.role==='cleaner'){data.guestPortalLinks=[];data.staffQuotes=[];data.inquiries=[];
  data.statementSchedules=[];
  data.financialAllocations=[];data.sharedCosts=[];data.workExpenses=[];data.propertyProfiles=[]; data.managementTerms=[];
  data.readinessPlans=[];data.readinessRecords=[];
  data.rentalTemplates=[];data.rentalAgreements=[];
  // A cleaner sees their own turnovers and codes, and tasks they raised or were given; never guest codes or other homes.
  data.turnovers=data.turnovers.filter(t=>t.status!=='draft'&&(t.cleanerId===actor.memberId||t.dispatch?.offers.some(o=>o.memberId===actor.memberId&&o.status==='pending'&&o.generation===t.dispatch?.generation))).map(t=>({...t,dispatch:t.dispatch?{...t.dispatch,offers:t.dispatch.offers.filter(o=>o.memberId===actor.memberId),reasons:[]}:undefined}))
  data.cleanerProfiles=data.cleanerProfiles.filter(p=>p.id===actor.memberId)
  data.tasks=data.tasks.filter(t=>t.assigneeId===actor.memberId||t.raisedBy===actor.id||t.work?.inspectorId===actor.memberId).map(t=>({...t,work:t.work?{...t.work,ownerTerms:undefined}:undefined}))
  const bookingIds=new Set(data.turnovers.map(t=>t.bookingId)),propertyIds=new Set([...data.turnovers,...data.tasks].map(t=>t.propertyId)),turnoverIds=new Set(data.turnovers.map(t=>t.id))
  data.codes=data.codes.filter(r=>r.holder==='cleaner'&&r.memberId===actor.memberId&&r.turnoverId&&turnoverIds.has(r.turnoverId))
  data.homeSettings=data.homeSettings.filter(r=>propertyIds.has(r.propertyId)).map(r=>({...r,cleanerId:null,maintenanceId:null,lockDeviceId:null,dispatch:undefined,guide:undefined}));data.notices=[];data.payouts=[];data.deliveries=[];data.postings=[]
  data.bookings=data.bookings.filter(b=>bookingIds.has(b.id)).map(({lifecycle:_life,blockUse:_use,guestName:_,guestEmail:_email,guestPhone:_phone,channelRef:_ref,...b})=>({...b,summary:'Reserved'}))
  data.properties=data.properties.filter(p=>propertyIds.has(p.id)).map(p=>({...p,ownerName:'',ownerEmail:'',commissionBps:0}))
  data.messages=[];data.threadCases=[];data.scheduled=[];data.inbox=[];data.recoveryPolicies=[];data.recoveries=data.recoveries.filter(r=>turnoverIds.has(r.turnoverId)&&r.issue?.source!=='feedback').map(r=>({...r,issue:undefined,proposal:r.proposal?{...r.proposal,creditCents:0,extraCleaningCents:0,guestText:'',baseline:'',alternative:undefined}:undefined,alternativeOrigin:undefined,recurrence:undefined,execution:undefined,previous:undefined,offerUrl:undefined,offerId:undefined,guestAcceptedAt:undefined,balanceCents:undefined,appliedBaseline:undefined}))
  data.ledgerSettings=[];data.members=data.members.filter(m=>m.id===actor.memberId);data.feeds=[];data.calendarDrafts=[];data.statements=[];data.events=[];data.connections=[];data.exports=[];data.requests=[]
  data.approvals=data.approvals.filter(a=>a.kind==='turnover'&&turnoverIds.has(a.recordId))
 }
 if(actor.isAgent){data.staffQuotes=[];data.inquiries=[];data.statementSchedules=[];data.financialAllocations=[];data.sharedCosts=[];data.workExpenses=[];data.propertyProfiles=[];data.managementTerms=[];data.readinessPlans=[];data.readinessRecords=[];data.rentalTemplates=[];data.rentalAgreements=[];data.recoveries=[];data.recoveryPolicies=[]}
 // Channel links and export tokens are capabilities; a bearer agent reads availability, not them.
 if(actor.isAgent){data.bookings=data.bookings.map(({lifecycle:_l,...b})=>b);data.connections=data.connections.map(r=>({...r,url:''}));data.exports=[];data.codes=[];data.notices=data.notices.map(n=>({...n,text:''}));data.messages=[];data.threadCases=[];data.scheduled=[];data.inbox=[];data.recoveryPolicies=[];data.recoveries=[];data.homeSettings=data.homeSettings.map(r=>({...r,guide:undefined}))}
 // The inbox's AI key stays sealed on the server; people see only its last four characters.
 data.verifications=verificationState(data,actor) as typeof data.verifications
 data.inbox=data.inbox.map(r=>({...r,ai:r.ai&&{...r.ai,keySealed:''}}))
 if(['owner','manager'].includes(actor.role)&&!actor.isAgent){const selected=data.bookings.filter(b=>b.lifecycle?.price&&(!page?.balanceBookingIds||page.balanceBookingIds.includes(b.id))),balances=await paymentBalances(env.DB,selected);for(const b of selected)(b as any).reservationBalance=balances.get(b.id)}
 const full=page?{channelAgent:emptyAgentState,agentKeys:[],importJobs:[],lockAccount:!managedInstall(env)&&await secureAccount(env,'seam'),messaging:{sms:!managedInstall(env)&&await secureAccount(env,'twilio'),booking:!managedInstall(env)&&await secureAccount(env,'booking')},direct:await calendarDirect(env.DB,page.balanceBookingIds??[])}:await (async()=>{
 return {channelAgent:actor.role==='owner'&&!actor.isAgent?await agentState(env.DB):emptyAgentState,promotions:await promotionState(env.DB,actor),privacy:await privacyState(env.DB,actor),restore:await restoreState(env.DB,actor),sharing:await sharingState(env,actor),taxes:await taxState(env.DB,actor),ownerOperations:await ownerOperationsState(env.DB,actor),...guestState(data,actor),ledger:await ledgerState(env.DB,actor),trustBank:await bankState(env.DB,actor),financialExceptions:await Promise.all((await caseState(env.DB,actor)).map(async row=>({...row,evidence:await caseEvidence({db:env.DB,data,before:data,actor,queries:[],now:new Date().toISOString(),entityId:null},row)}))),qbo:await qboState(env,actor),books:actor.scope&&!actor.scope.actions.includes('*')?null:await booksState(env,actor),direct:await directState(env,actor),actor,origin:env.AUTH_ORIGIN,local:env.AUTH_LOCAL==='true',workerName:env.CABIN_WORKER_NAME??(new URL(env.AUTH_ORIGIN).hostname.endsWith('.workers.dev')?new URL(env.AUTH_ORIGIN).hostname.split('.')[0]:null),managed:managedInstall(env),lockAccount:!managedInstall(env)&&await secureAccount(env,'seam'),messaging:{sms:!managedInstall(env)&&await secureAccount(env,'twilio'),booking:!managedInstall(env)&&await secureAccount(env,'booking')},agentKeys:await agentKeys(env,actor),importJobs:await importJobs(env.DB,actor)}
 })()
 data.collectionPlans=[]
 if(actor.role==='cleaner'||actor.isAgent)data.lockFailures=[]
 else for(const failure of data.lockFailures)if(failure.approval)delete failure.approval.bodySealed
 const lockRepairAssignees = !page && !actor.isAgent && ['owner','manager'].includes(actor.role) &&
  (hasAction(actor,reportLockFailure) || hasAction(actor,'task.assign'))
  ? data.properties.filter(p=>permitsProperty(actor,p.id)).map(p=>({
   propertyId:p.id,choices:data.members.filter(m=>canRepairLock(m,p.id)).map((m):[string,string]=>[m.id,m.name]),
  })) : []
 data.rateObservations=[]
 const gaps=includeGapRecommendations&&'promotions' in full&&full.promotions?await gapRecommendations(env.DB,actor,data,full.direct.homes,full.direct.stays,full.promotions.policies):undefined
 const reviewAccess = !actor.isAgent && ['owner', 'manager'].includes(actor.role)
 const state={...data,...full,aiHold:reviewAccess?await aiHold(env):null,hostReviewPolicies:reviewAccess?data.hostReviewPolicies:[],hostReviews:reviewAccess?hostReviewQueue(data,Date.now()):[],gapRecommendations:gaps,lockRepairAssignees,actor,origin:env.AUTH_ORIGIN,local:env.AUTH_LOCAL==='true',workerName:env.CABIN_WORKER_NAME??(new URL(env.AUTH_ORIGIN).hostname.endsWith('.workers.dev')?new URL(env.AUTH_ORIGIN).hostname.split('.')[0]:null),managed:managedInstall(env),...(env.RER_DEMO==='1'&&{demo:true})}
 await assertLive(env.DB,actor);return projectState(state,actor)
}
/** A completed turnover's cover photo, or any photo by id: owners and managers, the turnover's cleaner once it is done, a task's assignee or reporter. */
export async function turnoverPhoto(db:D1Database,actor:Actor,id:string,byPhotoId=false,expected?:{id:string;bookingId:string;propertyId:string}){
 need(!actor.isAgent,'Human access required for photo evidence',403);await assertLive(db,actor)
 const photo=await db.prepare(`SELECT p.turnover_id,p.mime_type,hex(p.bytes) AS bytes_hex,r.kind,r.data FROM cb_photos p JOIN cb_records r ON r.id=p.turnover_id AND r.kind IN ('turnovers','tasks','propertyProfiles') WHERE p.id=${byPhotoId?'?':"(SELECT json_extract(data,'$.completion.photoId') FROM cb_records WHERE kind='turnovers' AND id=?)"}`).bind(id).first<any>()
 need(photo,'Photo not found',404);const row=JSON.parse(photo.data),cleaner=actor.role==='cleaner'
 if(expected)need(photo.kind==='turnovers'&&photo.turnover_id===expected.id&&row.bookingId===expected.bookingId&&row.propertyId===expected.propertyId,'Photo not found for this reservation',404)
 const allowed=photo.kind==='turnovers'?cleaner&&row.cleanerId===actor.memberId&&row.status==='completed':cleaner&&(row.assigneeId===actor.memberId||row.raisedBy===actor.id||row.work?.inspectorId===actor.memberId)
 need(actor.role==='owner'||actor.role==='manager'||allowed,'Photo not found',404)
 need(typeof photo.bytes_hex==='string'&&photo.bytes_hex.length>0&&/^(?:[0-9A-F]{2})+$/.test(photo.bytes_hex),'Stored photo evidence is invalid',500)
 const hex:string=photo.bytes_hex,bytes=Uint8Array.from(hex.match(/../g)!,value=>parseInt(value,16)).buffer
 await assertLive(db,actor);return {bytes,mimeType:photo.mime_type as string}
}
