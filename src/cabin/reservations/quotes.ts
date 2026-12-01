import type { Bindings } from '../../auth.server'
import { type Context, type Data, type Actor, need, text, newId, sha, manager, preparer, query } from '../model'
import { assertLive, commitRecords, mutate, load, SYSTEM } from '../storage'
import { homes, stay } from '../direct/store'
import type { DirectHome, Quote } from '../direct/types'
import { quote } from '../direct/rules'
import { homeSettings } from '../homes'
import { localDay } from '../clock'
import { managementFor } from '../properties/terms'
import { seal, unseal } from '../seal'
import { assertContactsAllowed } from '../privacy/contacts'
import { permitsProperty, requireAction, requireProperty } from '../permissions/policy'
import { sharesCapacity } from '../capacity'
import { addDays, overlaps } from '../inventory'
export interface StaffQuoteVersion { revision:string; price:Quote; home:DirectHome; baseline:string; expiresAt:string; hold:boolean; at:string; actorId:string }
export interface StaffQuote { id:string; revision:string; propertyId:string; guestName:string; email:string; createdBy:string; tokenHash:string; tokenSealed:string; status:'issued'|'accepted'|'expired'; versions:StaffQuoteVersion[]; holdBookingId?:string; bookingId?:string; stayId?:string; acceptedAt?:string; acceptedRevision?:string; messageId?:string }
export interface QuoteDraft {
 id:string; revision:string; propertyId:string; status:'draft'; price:Quote; baseline:string
 preparedAt:string; preparedBy:string; preparedByLabel?:string
}
export class QuoteRefusal extends Error {
 constructor(readonly code:string, message:string, readonly status:number) { super(message) }
}
export const currentQuote=(row:StaffQuote)=>row.versions[row.versions.length-1]
function release(c:Context,row:StaffQuote){const b=c.data.bookings.find(b=>b.id===row.holdBookingId);if(b&&b.status==='confirmed'){b.status='cancelled';b.cancelled=true;b.revision=newId()}}
export function expireQuotes(c:Context){for(const row of c.data.staffQuotes)if(row.status==='issued'&&Date.parse(currentQuote(row).expiresAt)<=Date.parse(c.now)){release(c,row);row.status='expired';row.revision=newId();const m=c.data.messages.find(m=>m.id===row.messageId);if(m?.status==='pending')m.status='discarded'}}
export async function sweepQuotes(env:Bindings){const data=await load(env.DB);if(data.staffQuotes.some(r=>r.status==='issued'&&Date.parse(currentQuote(r).expiresAt)<=Date.now()))await mutate(env.DB,SYSTEM,'quote.expired',c=>expireQuotes(c))}
async function baseline(data:Data,home:DirectHome,start:string){return sha(JSON.stringify({home,template:data.rentalTemplates.find(t=>t.propertyId===home.propertyId),settings:homeSettings(data,home.propertyId),occupancy:data.propertyProfiles.find(p=>p.propertyId===home.propertyId)?.occupancyLimit,capacity:data.propertyProfiles.map(p=>[p.propertyId,p.inventoryUnits]),management:managementFor(data,home.propertyId,start)}))}
async function staffPrice(c:Context,propertyId:string,input:Record<string,unknown>,holdBookingId?:string){
 requireProperty(c.actor,propertyId)
 const home=(await homes(c.db)).find(h=>h.enabled&&h.propertyId===propertyId)
 need(home,'Publish this home’s direct booking page first',409)
 const expired=new Set(c.data.staffQuotes.filter(r=>r.status==='issued'&&Date.parse(currentQuote(r).expiresAt)<=Date.parse(c.now)).map(r=>r.holdBookingId))
 const bookings=c.data.bookings.filter(b=>b.id!==holdBookingId).map(b=>expired.has(b.id)?{...b,status:'cancelled' as const}:b)
 const price=quote(home,bookings,input,localDay(Date.parse(c.now),homeSettings(c.data,propertyId).timeZone),undefined,c.data)
 price.managementVersion=managementFor(c.data,propertyId,price.start).id
 const profile=c.data.propertyProfiles.find(v=>v.propertyId===propertyId)
 need(!profile||price.guests<=profile.occupancyLimit,'Guest count exceeds the property occupancy limit')
 return {home,price,bookings}
}
async function draftBaseline(c:Context,{home,price,bookings}:Awaited<ReturnType<typeof staffPrice>>){
 const margin=Math.max(home.preparationNights??0,home.minGapNights)
 const range={start:addDays(price.start,-margin),end:addDays(price.end,margin)}
 const inventory=bookings.filter(b=>sharesCapacity(c.data,home.propertyId,b.propertyId)&&overlaps(b,range))
  .map(b=>[b.id,b.propertyId,b.start.slice(0,10),b.end.slice(0,10),b.status])
 return sha(JSON.stringify([await baseline(c.data,home,price.start),inventory]))
}

/** A saved internal price review, shared by the staff form and the company agent. */
export async function prepareStaffQuote(env:Bindings,actor:Actor,input:Record<string,unknown>):Promise<QuoteDraft>{
 preparer(actor)
 requireAction(actor,'quote.prepare')
 await assertLive(env.DB,actor)
 const before=await load(env.DB)
 const c:Context={db:env.DB,actor,before,data:structuredClone(before),queries:[],now:new Date().toISOString(),entityId:null}
 const previous=c.data.quoteDrafts.find(row=>row.id===input.id&&permitsProperty(actor,row.propertyId))
 if(input.id!==undefined&&!previous)throw new QuoteRefusal('record_not_found','Quote draft not found',404)
 if(previous&&previous.revision!==input.revision)throw new QuoteRefusal('quote_requires_review','This draft changed. Reopen it in Reservations.',409)
 const propertyId=previous?.propertyId??input.propertyId
 if(typeof propertyId!=='string'||!permitsProperty(actor,propertyId)||!c.data.properties.some(p=>p.id===propertyId))throw new QuoteRefusal('record_not_found','Property not found',404)
 let current
 try{current=await staffPrice(c,propertyId,input)}
 catch(error){
  const status=(error as {status?:number}).status
  if(error instanceof Error&&(status===400||status===409))throw new QuoteRefusal(status===409?'quote_unavailable':'invalid_quote',error.message,status)
  throw error
 }
 const draft:QuoteDraft={id:previous?.id??newId(),revision:newId(),propertyId,status:'draft',price:current.price,baseline:await draftBaseline(c,current),preparedAt:c.now,preparedBy:actor.id,...(actor.agent?{preparedByLabel:actor.agent.label}:{})}
 if(previous)c.data.quoteDrafts[c.data.quoteDrafts.indexOf(previous)]=draft
 else c.data.quoteDrafts.push(draft)
 c.entityId=draft.id
 try{await commitRecords(c,'quote.prepare')}
 catch(error){
  if(error instanceof Error&&(error as {status?:number}).status===409)throw new QuoteRefusal('quote_requires_review',error.message,409)
  throw error
 }
 return draft
}
export async function quoteByToken(data:Data,token:unknown){need(typeof token==='string'&&/^[a-f0-9-]{72}$/.test(token),'Quote not found',404);const hash=await sha(token),row=data.staffQuotes.find(r=>r.tokenHash===hash);need(row,'Quote not found',404);return row}
export async function validateQuote(c:Pick<Context,'data'|'db'|'now'>,row:StaffQuote,revision?:unknown){
 need(row.status==='issued'&&Date.parse(currentQuote(row).expiresAt)>Date.parse(c.now),'This quote expired or was already accepted. Ask the host for a new quote.',409)
 need(!revision||row.revision===revision,'This quote changed. Review the latest terms before signing.',409)
 const v=currentQuote(row),home=(await homes(c.db)).find(h=>h.enabled&&h.propertyId===row.propertyId);need(home,'This home is no longer available',409)
 need(v.baseline===await baseline(c.data,home,v.price.start),'The home’s terms changed. Ask the host for a revised quote before payment.',409)
 const price=quote(home,c.data.bookings.filter(b=>b.id!==row.holdBookingId),{...v.price},localDay(Date.parse(c.now),homeSettings(c.data,home.propertyId).timeZone),undefined,c.data);price.managementVersion=managementFor(c.data,home.propertyId,price.start).id
 need(JSON.stringify(price)===JSON.stringify(v.price),'The price changed. Ask the host for a revised quote before payment.',409)
 await assertContactsAllowed(c.db,[row.email]);return {home,price}
}
export function acceptQuote(c:Context,row:StaffQuote,revision:unknown,bookingId:string,stayId:string){need(row.revision===revision,'This quote changed. Review the latest terms.',409);release(c,row);row.status='accepted';row.acceptedAt=c.now;row.acceptedRevision=row.revision;row.bookingId=bookingId;row.stayId=stayId}
export async function acceptedQuote(env:Bindings,token:unknown){const row=await quoteByToken(await load(env.DB),token);if(row.status!=='accepted')return null;const s=await stay(env.DB,row.stayId!);need(!s.restored&&s.bookingLinkSealed&&s.email,'This booking link is unavailable',410);const saved=await unseal(env.SESSION_SECRET,'direct-booking-link',s.bookingLinkSealed);need(saved,'This booking link is unavailable',410);return {id:s.id,token:saved,url:env.AUTH_ORIGIN+'/book/stay/'+saved,bookingUrl:env.AUTH_ORIGIN+'/book/stay/'+saved}}
export async function staffQuoteCommand(env:Bindings,actor:Actor,name:string,p:Record<string,unknown>){
 manager(actor);need(!actor.isAgent,'Human staff required',403)
 return mutate(env.DB,actor,name,async c=>{
  expireQuotes(c)
  need(name==='quote.issue'||name==='quote.revise'||name==='quote.expire','Unknown quote command',404)
  let row=name==='quote.issue'?undefined:c.data.staffQuotes.find(r=>r.id===p.id)
  if(name!=='quote.issue'){need(row&&row.status==='issued'&&row.revision===p.revision,'Quote changed or is no longer open',409);need(!c.data.messages.some(m=>m.id===row!.messageId&&m.status==='sending'),'Quote email is being sent. Wait for its result.',409)}
  if(name==='quote.expire'){release(c,row!);row!.status='expired';row!.revision=newId();const m=c.data.messages.find(m=>m.id===row!.messageId);if(m?.status==='pending')m.status='discarded';return row}
  const draft=name==='quote.issue'?c.data.quoteDrafts.find(d=>d.id===p.draftId):undefined
  if(name==='quote.issue'&&(!draft||draft.revision!==p.revision))throw new QuoteRefusal('quote_requires_review','Prepare and review the current quote draft before issuing it.',409)
  const propertyId=(draft??row)!.propertyId
  let current
  try{current=await staffPrice(c,propertyId,draft?{...draft.price}:p,row?.holdBookingId)}
  catch(error){
   const status=(error as {status?:number}).status
   if(draft&&error instanceof Error&&(status===400||status===409))throw new QuoteRefusal('quote_requires_review',`${error.message} Prepare and review an updated draft before issuing.`,409)
   throw error
  }
  const {home,price}=current
  if(draft&&(draft.baseline!==await draftBaseline(c,current)||JSON.stringify(draft.price)!==JSON.stringify(price)))throw new QuoteRefusal('quote_requires_review','Rates, terms or availability changed. Prepare and review an updated draft before issuing.',409)
  const guestName=row?.guestName??text(p.guestName,'guest name',120),email=row?.email??text(p.email,'guest email',254).toLowerCase();need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid guest email');await assertContactsAllowed(c.db,[email])
  const expiry=String(p.expiresAt??''),ms=Date.parse(expiry);need(/(?:Z|[+-]\d{2}:\d{2})$/.test(expiry)&&Number.isFinite(ms)&&ms>Date.parse(c.now),'Enter a future quote expiry with a time zone');const expiresAt=new Date(ms).toISOString()
  const token=row?await unseal(env.SESSION_SECRET,'staff-quote',row.tokenSealed):newId()+newId();need(token,'Quote link unavailable',410)
  if(row){release(c,row);const m=c.data.messages.find(m=>m.id===row!.messageId);if(m?.status==='pending')m.status='discarded'}
  else{row={id:newId(),revision:newId(),propertyId:home.propertyId,guestName,email,createdBy:actor.id,tokenHash:await sha(token),tokenSealed:await seal(env.SESSION_SECRET,'staff-quote',token),status:'issued',versions:[]};c.data.staffQuotes.push(row)}
  row.revision=newId();const hold=p.hold==='yes'||p.hold===true;row.versions.push({revision:row.revision,price,home:structuredClone(home),baseline:await baseline(c.data,home,price.start),expiresAt,hold,at:c.now,actorId:actor.id})
  if(hold){const id=newId();row.holdBookingId=id;c.data.bookings.push({id,revision:newId(),uid:'quote-'+id,quoteId:row.id,propertyId:home.propertyId,channel:'direct',kind:'block',start:price.start,end:price.end,summary:'Quote inventory hold',status:'confirmed',cancelled:false,approvedAt:c.now,source:'request'})}else delete row.holdBookingId
  const id=newId();row.messageId=id
  c.data.messages.push({id,revision:newId(),propertyId:home.propertyId,bookingId:null,email,phone:null,ref:null,channel:'email',direction:'out',source:'host',status:'pending',subject:'Your vacation rental quote',text:`${guestName}, review your itemized USD quote and cancellation terms: ${env.AUTH_ORIGIN}/book/quote/${token}\nTotal: USD ${(price.totalCents/100).toFixed(2)}. Expires ${expiresAt}. ${hold?'Nights are held until expiry.':'Nights are not held until checkout.'}`,detail:null,replyTo:null,headerId:null,sentBy:actor.id,approvalId:null,scheduledId:null,providerId:null,grounds:[],createdAt:c.now,sentAt:null})
  if(draft){
   c.data.quoteDrafts=c.data.quoteDrafts.filter(d=>d.id!==draft.id)
   c.queries.push(query("DELETE FROM cb_records WHERE kind='quoteDrafts' AND id=?",draft.id))
  }
  c.entityId=row.id;return row
 })
}
