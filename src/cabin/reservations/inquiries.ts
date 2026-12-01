import { type Context, type GuestMessage, need, newId, owner, property, sha, text, integer } from '../model'
import { localDay } from '../clock'
import { homeSettings } from '../homes'
import { held, overlaps, describe } from '../inventory'
import { checkpoint } from '../privacy'
import { completion } from '../privacy/records'
import { eraseChannelEvidence } from '../channel-agent/retention'
import { rows } from '../channel-agent/store'
import { PROFILE, type Profile } from '../channel-agent/types'
import type { ReadAction } from '../channel-agent/read-types'
import { sharingAllowed } from '../connections/guard'
import { inboxManager, inquiryFollowup } from '../inbox/team/inquiries'
import { teamSettings } from '../inbox/team/settings'
import { messageKey, threadId } from '../inbox/threads'

/** A source inquiry never takes inventory or establishes a channel decision. */
export interface Inquiry {
 id:string; revision:string; propertyId:string; channel:Profile['channel']; profileId:string; generation:string;
 sourceId:string; sourceThreadId:string; threadRef:string; sourceUrl:string; observedAt:string; fingerprint:string;
 guestName:string; start:string; end:string; guests:number; quoteCents:number; currency:'USD'; sourceText:string; deadline:string;
 status:'needs_review'|'inquiry'|'erased'; messageId:string|null; threadId:string|null;
 reviewedBy:string|null; reviewedAt:string|null; deadlineStage:'pending'|'approaching'|'elapsed'; restorePaused?:boolean;
 guestVerification?:GuestVerification; screening?:InquiryScreening;
}
type GuestVerification = 'unknown' | 'verified' | 'unverified'
interface InquiryScreening {
 outcome:'qualifies'|'staff_review'; reason:string; checkedAt:string; ruleRevision:string;
}
export interface InquiryScreeningRules {
 id:string; revision:string; propertyId:string; enabled:boolean;
 minNights:number; maxNights:number; maxGuests:number; minLeadDays:number;
}
const dayMs = 86_400_000

function saveScreeningRules(c:Context,p:Record<string,unknown>){
 const home=property(c,p.propertyId),old=c.data.inquiryScreeningRules.find(row=>row.propertyId===home.id)
 need((p.revision??'')===(old?.revision??''),'Screening rules changed. Reload before saving.',409)
 const whole=(value:unknown,label:string,min:number,max:number)=>integer(Number(text(String(value??''),label,20)),label,min,max)
 const minNights=whole(p.minNights,'Minimum nights',1,365),maxNights=whole(p.maxNights,'Maximum nights',minNights,365)
 const row:InquiryScreeningRules={
  id:old?.id??newId(),revision:newId(),propertyId:home.id,enabled:p.enabled===true||p.enabled==='yes',
  minNights,maxNights,maxGuests:whole(p.maxGuests,'Maximum guests',1,1000),minLeadDays:whole(p.minLeadDays,'Minimum lead days',0,730),
 }
 if(old)Object.assign(old,row);else c.data.inquiryScreeningRules.push(row)
 c.entityId=row.id
 return row
}

function screeningReason(c:Context,q:Inquiry,rules:InquiryScreeningRules){
 if(Date.parse(c.now)>=Date.parse(q.deadline))return 'The source deadline has elapsed locally.'
 const overlap=held(c,q.propertyId).find(b=>overlaps(b,q))
 if(overlap)return `Overlaps ${describe(overlap)}.`
 const nights=(Date.parse(q.end)-Date.parse(q.start))/dayMs
 if(nights<rules.minNights||nights>rules.maxNights)return `The stay must be ${rules.minNights} to ${rules.maxNights} nights.`
 if(q.guests>rules.maxGuests)return `The listing allows up to ${rules.maxGuests} guests for pre-approval.`
 const today=localDay(Date.parse(c.now),homeSettings(c,q.propertyId).timeZone)
 if((Date.parse(q.start)-Date.parse(today))/dayMs<rules.minLeadDays)return `Arrival requires at least ${rules.minLeadDays} days of lead time.`
 if(q.guestVerification==='unverified')return 'Guest verification was marked unverified in the source review.'
 if(q.guestVerification!=='verified')return 'Guest verification is unknown.'
 return null
}

function screenInquiry(c:Context,q:Inquiry,rules:InquiryScreeningRules,verification:unknown){
 const value=verification??q.guestVerification??'unknown'
 need(value==='unknown'||value==='verified'||value==='unverified','Choose the guest verification shown in the source')
 q.guestVerification=value
 const reason=screeningReason(c,q,rules)
 if(reason)inquiryFollowup(c,q,q.screening?.outcome!=='staff_review')
 q.screening={
  outcome:reason?'staff_review':'qualifies',reason:reason??'The stay meets the saved rules, guest verification was recorded, and the nights are available.',
  checkedAt:c.now,ruleRevision:rules.revision,
 }
 q.revision=newId()
}
function timestamp(value:unknown,label:string){
 const s=text(value,label,30),n=Date.parse(s)
 need(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s)&&Number.isFinite(n)&&new Date(n).toISOString()===s.replace(/Z$/,s.includes('.')?'Z':'.000Z'),`${label} must be an exact UTC timestamp`)
 return s
}
function date(value:string){need(/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value,'Inquiry dates must be real calendar dates');return value}
/** Erased source IDs remain tombstones across profile reconnection and changed source states. */
export async function guardInquirySource(c:Context,p:Profile,sourceId:string){
 const id='inquiry:'+await sha(JSON.stringify([p.channel,p.id,sourceId])),old=c.data.inquiries.find(q=>q.id===id)
 if(old&&(old.status==='erased'||old.restorePaused))throw Object.assign(new Error('Inquiry was erased or restored inactive; source replay is refused'),{status:409,discardChannelEvidence:true})
 return {id,old}
}
/** Existing authorized reservation reads may observe inquiries; identity is reviewed natively before a thread is created. */
export async function captureInquiry(c:Context,p:Profile,a:ReadAction,r:Record<string,string>,observedAt:string){
 const sourceId=text(r.reservationId,'source inquiry ID',500),sourceThreadId=text(r.threadId,'source thread ID',500)
 const start=date(r.start),end=date(r.end);need(start<end&&Date.parse(end)-Date.parse(start)<=365*86400000,'Inquiry must request 1 to 365 nights')
 need(r.currency==='USD','Inquiry quote currency must be explicit USD')
 need(/^\d+(?:\.\d{1,2})?$/.test(r.quote),'Inquiry quote must be a nonnegative USD amount')
 const quoteCents=integer(Math.round(Number(r.quote)*100),'Inquiry quote cents'),guests=integer(Number(r.guests),'Inquiry guest count',1,1000)
 const deadline=timestamp(r.deadline,'Source deadline'),guestName=text(r.guestName,'source guest name',500),sourceText=text(r.message,'source inquiry message',8000)
 const {id,old}=await guardInquirySource(c,p,sourceId)
 const threadRef='inquiry-thread:'+await sha(JSON.stringify([p.channel,p.id,sourceThreadId]))
 if(c.data.inquiries.some(q=>q.status==='erased'&&q.threadRef===threadRef))throw Object.assign(new Error('Source thread was erased; replay is refused'),{status:409,discardChannelEvidence:true})
 const fingerprint=await sha(JSON.stringify({sourceId,sourceThreadId,start,end,guests,quoteCents,deadline,guestName,sourceText}))
 need(!old||old.fingerprint===fingerprint,'Source inquiry identity or terms changed; owner reconciliation required',409)
 need(!old||Date.parse(observedAt)>=Date.parse(old.observedAt),'Inquiry observation is stale',409)
 if(old){if(old.status==='needs_review'&&old.generation!==p.generation){old.generation=p.generation;old.observedAt=observedAt;old.revision=newId()}return old.id}
 // A thread with conflicting guest identity is ambiguous; never resolve by name or silently merge it.
 need(!c.data.inquiries.some(q=>q.threadRef===threadRef&&q.status!=='erased'&&q.guestName!==guestName),'Source thread identity is ambiguous; owner reconciliation required',409)
 const q:Inquiry={id,revision:newId(),propertyId:p.propertyId,channel:p.channel,profileId:p.id,generation:p.generation,sourceId,sourceThreadId,threadRef,sourceUrl:a.readUrl,observedAt,fingerprint,guestName,start,end,guests,quoteCents,currency:'USD',sourceText,deadline,status:'needs_review',messageId:null,threadId:null,reviewedBy:null,reviewedAt:null,deadlineStage:'pending'}
 c.data.inquiries.push(q);c.entityId=q.id;return q.id
}
function inquiryThreadIds(c:Context,q:Inquiry){
 return new Set(c.data.inquiries.filter(row=>row.threadRef===q.threadRef).flatMap(row=>row.threadId?[row.threadId]:[]))
}
export function eraseInquiry(c:Context,q:Inquiry){
 const ids=inquiryThreadIds(c,q)
 for(const related of c.data.inquiries.filter(row=>row.threadRef===q.threadRef)){related.status='erased';related.guestName='Erased guest';related.sourceText='';related.sourceId='';related.sourceThreadId='';related.sourceUrl='';related.revision=newId();delete related.guestVerification;delete related.screening}
 for(const m of c.data.messages.filter(m=>m.id===q.messageId||m.ref===q.threadRef)){m.text='Erased inquiry';m.subject='Erased inquiry';m.status='discarded';m.revision=newId()}
 for(const row of c.data.threadCases.filter(r=>ids.has(r.id))){row.guest='Erased guest';row.status='answered';row.waitingSince=null;row.dueAt=null;row.claim=null;row.notes=[];row.handovers=[];row.revision=newId()}
 for(const n of c.data.notices.filter(n=>ids.has(n.recordId))){n.text='';n.subject='Erased inquiry';n.status='suppressed';n.revision=newId()}
}
export async function inquiryCommand(c:Context,name:string,p:Record<string,unknown>){
 if(!name.startsWith('inquiry.'))return undefined
 owner(c.actor);need(!c.actor.isAgent,'A native owner must review source identity',403)
 if(name==='inquiry.screening.save')return saveScreeningRules(c,p)
 const q=c.data.inquiries.find(q=>q.id===text(p.id,'inquiry'));need(q,'Inquiry not found',404)
 need(q.revision===p.revision,'Inquiry changed. Review the current source record.',409);c.entityId=q.id
 if(name==='inquiry.erase'){need(p.confirm==='yes','Confirm inquiry erasure');const ids=inquiryThreadIds(c,q);need(!c.data.notices.some(n=>ids.has(n.recordId)&&n.status==='sending'),'Inquiry notice is in flight; reconcile it before erasing',409);await eraseChannelEvidence(c,{entity:'guest',id:q.id,revision:q.revision,bookings:new Set(),properties:new Set([q.propertyId]),values:[q.guestName,q.sourceText]});eraseInquiry(c,q);c.queries.push(...await checkpoint(c.db));const receiptId=await completion(c,'inquiry',q.id,[]);return {...q,receiptId}}
 const rules=c.data.inquiryScreeningRules.find(row=>row.propertyId===q.propertyId&&row.enabled)
 if(name==='inquiry.screen'){
  need(q.status==='inquiry'&&q.threadId&&!q.restorePaused,'Only active, reviewed source inquiries can be screened',409)
  need(rules,'Enable pre-approval screening for this listing first',409)
  screenInquiry(c,q,rules,p.guestVerification)
  return q
 }
 need(name==='inquiry.review','Unknown inquiry command',404)
 need(q.status==='needs_review'&&!q.restorePaused,'This source inquiry is no longer awaiting review',409)
 need(p.confirm==='yes'&&p.sourceThreadId===q.sourceThreadId,'Confirm the exact source thread identity; name-only matches are refused',409)
 await sharingAllowed(c.db,'calendars','calendar:read',q.propertyId)
 const profile=(await rows<Profile>(c.db,PROFILE)).find(row=>row.id===q.profileId)
 need(profile?.status==='connected'&&profile.generation===q.generation&&profile.propertyId===q.propertyId,'Channel authority changed; reconnect and obtain a fresh source read',409)
 const team=teamSettings(c.data),to=inboxManager(c.data,team.escalationMemberId,q.propertyId)
 need(team.since&&to,'Configure an accountable inbox escalation manager for this home in Settings first',409)
 const m:GuestMessage={id:newId(),revision:newId(),propertyId:q.propertyId,bookingId:null,email:null,phone:null,ref:q.threadRef,channel:q.channel,direction:'in',source:'guest',status:'received',subject:'Source inquiry',text:q.sourceText,detail:'Source thread reviewed by the installation owner. No channel action sent.',replyTo:null,headerId:null,sentBy:null,approvalId:null,scheduledId:null,providerId:'channel-read:'+q.id,grounds:[],createdAt:c.now,sentAt:q.observedAt}
 c.data.messages.push(m);q.messageId=m.id;q.threadId=threadId(messageKey(c.data,m));q.reviewedBy=c.actor.id;q.reviewedAt=c.now;q.status='inquiry';q.revision=newId()
 if(rules)screenInquiry(c,q,rules,p.guestVerification)
 return q
}
