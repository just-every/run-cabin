import { need, sha, type Booking } from '../model'
import { normalizeProvider, type Normalized } from './providers'
import { load } from '../storage'
import { overlaps } from '../inventory'
import { importRecordId, listingId } from './provider-ids'

export async function importedReservationIds(db: D1Database, provider: Normalized['provider'], bookings: Booking[]) {
 const jobs = await db.prepare('SELECT id FROM cb_provider_moveins WHERE provider=?').bind(provider).all<{id:string}>()
 const jobIds = new Set(jobs.results.map(job=>job.id))
 const ids = new Set<string>()
 for(const booking of bookings){
  const split = booking.id.indexOf(':stay:')
  if(split>=0&&(jobIds.has(booking.id.slice(0,split))||provider==='lodgify'&&booking.id.startsWith('migrate:lodgify:stay:')))ids.add(booking.id.slice(split+':stay:'.length))
 }
 return ids
}

/** Refusals retain their source IDs; no reservation whose listing/guest was refused can slip through. */
export async function providerPlan(db:D1Database,input:Record<string,unknown>):Promise<Normalized>{
 let plan:Normalized
 try{plan=normalizeProvider(input.provider,input.files,input.asOf,input.mappings)}catch(error){need(false,(error as Error).message,422)}
 const data=await load(db)
 const refuse=(kind:string,externalId:string,reason:string,location?:{file:string;row:number})=>plan.refusals.push({file:location?.file??'Move-in validation',row:location?.row??0,kind,externalId,reason})
 const homes=[] as Normalized['homes']
 for(const home of plan.homes){
  const id=listingId(plan.provider,home.externalId)
  const erased=await db.prepare("SELECT 1 FROM cb_erasure_fences WHERE entity='property' AND id_hash IN (?,?)").bind(await sha(id),await sha(home.ownerEmail)).first()
  if(erased)refuse('listing',home.externalId,'This listing or owner identity was erased. It cannot be reimported.',home.location)
  else if(data.properties.some(p=>p.id===id))refuse('listing',home.externalId,'This provider listing already exists in Cabin. Undo the earlier import or use that listing.',home.location)
  else homes.push(home)
 }
 plan.homes=homes
 const guests=new Map<string,Normalized['guests'][number]>()
 const stays=[] as Normalized['stays'],ids=new Set<string>()
 const importedIds=await importedReservationIds(db,plan.provider,data.bookings)
 for(const stay of plan.stays){
  if(ids.has(stay.externalId)){refuse('reservation',stay.externalId,'Duplicate source reservation ID.',stay.location);continue}
  // Check the source identity first so a later row cannot inherit the guest of a refused duplicate.
  ids.add(stay.externalId)
  if(!homes.some(h=>h.externalId===stay.listingId)){refuse('reservation',stay.externalId,`Listing ${stay.listingId} was refused or is missing.`,stay.location);continue}
  const guest=plan.guests.find(g=>g.externalId===stay.guestId&&g.location?.file===stay.location?.file&&g.location?.row===stay.location?.row)
  if(!guest){refuse('reservation',stay.externalId,`Guest ${stay.guestId} was refused or is missing.`,stay.location);continue}
  if(importedIds.has(stay.externalId)){refuse('reservation',stay.externalId,'This provider reservation already exists in Cabin. Reconcile the listing change before importing it again.',stay.location);continue}
  const hit=stay.status==='confirmed'&&stays.find(s=>s.listingId===stay.listingId&&s.status==='confirmed'&&overlaps(s,stay))
  if(hit){refuse('reservation',stay.externalId,`Overlaps reservation ${hit.externalId}. Resolve this at the source before switching.`,stay.location);continue}
  stays.push(stay)
  const previous=guests.get(guest.externalId)
  if(!previous)guests.set(guest.externalId,guest)
  else if(previous.name!==guest.name||previous.email!==guest.email||previous.phone!==guest.phone)stay.guestContact={name:guest.name,email:guest.email,phone:guest.phone}
 }
 plan.stays=stays
 plan.guests=[...guests.values()]
 const balances=[] as Normalized['balances'],balanceIds=new Set<string>()
 const existingBalances=new Set(plan.provider==='lodgify'?(await db.prepare("SELECT id FROM cb_opening_balances WHERE id LIKE 'migrate:lodgify:balance:%'").all<{id:string}>()).results.map(row=>row.id):[])
 for(const b of plan.balances){
  const home=homes.find(h=>h.externalId===b.listingId)
  if(!home)refuse('owner balance',b.externalId,`Listing ${b.listingId} was refused or is missing.`,b.location)
  else if(balanceIds.has(b.externalId))refuse('owner balance',b.externalId,'Duplicate balance source ID.',b.location)
  else if(existingBalances.has(importRecordId(plan.provider,'','balance',b.externalId)))refuse('owner balance',b.externalId,'This Lodgify opening balance already exists in Cabin.',b.location)
  else if(b.ownerEmail.toLowerCase()!==home.ownerEmail.toLowerCase())refuse('owner balance',b.externalId,'Balance owner does not match the listing owner.',b.location)
  else{balanceIds.add(b.externalId);balances.push(b)}
 }
 plan.balances=balances
 for(const home of homes){
  if(!balances.some(b=>b.listingId===home.externalId))refuse('owner balance',home.externalId,'No verified opening owner balance supplied for this listing. Supply an explicit USD balance, including zero, or explain the missing balance before sign-off.',home.location)
 }
 need(plan.homes.length>0||plan.refusals.length>0,'No listings or reservations were found in these exports',422)
 return plan
}
