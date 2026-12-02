import { need, sha } from '../model'
import { listingId, type Normalized } from './providers'
import { planMembers } from './provider-members'
import { load } from '../storage'
import { overlaps } from '../inventory'
/** Refusals retain their source IDs; no reservation whose listing/guest was refused can slip through. */
export async function providerPlan(db:D1Database,plan:Normalized,ownerEmail:string):Promise<Normalized>{
 const data=await load(db)
 const refuse=(kind:string,externalId:string,reason:string,location?:{file:string;row:number})=>plan.refusals.push({file:location?.file??'Move-in validation',row:location?.row??0,kind,externalId,reason})
 const homes=[] as Normalized['homes']
 for(const home of plan.homes){
  const id=listingId(plan.provider,home.externalId)
  const erased=await db.prepare("SELECT 1 FROM cb_erasure_fences WHERE entity='property' AND id_hash IN (?,?)").bind(await sha(id),await sha(home.ownerEmail)).first()
  if(erased)refuse('home',home.externalId,'This listing or owner identity was erased. It cannot be reimported.',home.location)
  else if(data.properties.some(p=>p.id===id))refuse('home',home.externalId,'This provider listing already exists in Cabin. Undo the earlier import or use that listing.',home.location)
  else {homes.push(home);continue}
  for(const link of home.links)if(link.location)refuse('link',home.externalId,'Link belongs to a refused listing.',link.location)
 }
 plan.homes=homes
 if(plan.provider==='guesty'){
  const owners=new Map<string,NonNullable<Normalized['owners']>[number]>()
  const conflicting=new Set<string>()
  for(const row of plan.owners??[]){
   const prior=owners.get(row.email)
   if(prior){
    if(prior.status!==row.status||prior.name!==row.name||prior.properties!==row.properties)conflicting.add(row.email)
    refuse('owner',row.externalId,'Duplicate owner email.',row.location);continue}
   owners.set(row.email,row)
  }
  const accepted=[]
  for(const [email,row] of owners){
   if(conflicting.has(email)){refuse('owner',row.externalId,'Conflicting owner identity or access in duplicate source rows.',row.location);continue}
   const owned=homes.filter(h=>h.ownerEmail===email)
   if(!owned.length||owned.some(h=>h.ownerName!==row.name)||row.properties&&String(owned.length)!==row.properties){
    refuse('owner',row.externalId,'Owner name, email or property count does not match the verified cutover ownership.',row.location);continue
   }
   if(!['active','activated','registered','inactive','not registered','disabled','pending','not invited','suspended'].includes(row.status)){
    refuse('owner',row.externalId,'Owner Portal access state is missing or unsupported. Portal access is withheld.',row.location);continue
   }
   accepted.push(row)
  }
  const active=new Set(accepted.filter(o=>['active','activated','registered'].includes(o.status)).map(o=>o.email))
  for(const home of homes)if(!active.has(home.ownerEmail))home.settings={...home.settings,ownerPortalBlocked:true}
  plan.owners=accepted
 }
 const contacts=plan.guests
 const guests=new Map<string,Normalized['guests'][number]>()
 for(const guest of plan.guests)if(!guests.has(guest.externalId))guests.set(guest.externalId,guest)
 plan.guests=[...guests.values()]
 const stays=[] as Normalized['stays'],ids=new Set<string>()
 for(const stay of plan.stays){
  const refuseStay=(reason:string)=>{
   refuse('reservation',stay.externalId,reason,stay.location)
   if(plan.sourceCounts)refuse('guest',stay.externalId,'Guest contact belongs to a refused reservation.',stay.location)
  }
  if(!homes.some(h=>h.externalId===stay.listingId)){refuseStay(`Listing ${stay.listingId} was refused or is missing.`);continue}
  if(!plan.guests.some(g=>g.externalId===stay.guestId)){refuseStay(`Guest ${stay.guestId} was refused or is missing.`);continue}
  if(ids.has(stay.externalId)){refuseStay('Duplicate source reservation ID.');continue}
  ids.add(stay.externalId)
  const hit=stay.status==='confirmed'&&stays.find(s=>s.listingId===stay.listingId&&s.status==='confirmed'&&overlaps(s,stay))
  if(hit){refuseStay(`Overlaps reservation ${hit.externalId}. Resolve this at the source before switching.`);continue}
  stays.push(stay)
 }
 plan.stays=stays
 if(plan.sourceCounts){
  const acceptedLocations=new Set(stays.map(s=>s.location))
  plan.guests=contacts.filter(g=>acceptedLocations.has(g.location))
  plan.members=await planMembers(db,plan,data,ownerEmail)
 }
 const balances=[] as Normalized['balances'],balanceIds=new Set<string>()
 for(const b of plan.balances){
  const home=homes.find(h=>h.externalId===b.listingId)
  if(!home)refuse('owner balance',b.externalId,`Listing ${b.listingId} was refused or is missing.`,b.location)
  else if(balanceIds.has(b.externalId))refuse('owner balance',b.externalId,'Duplicate balance source ID.',b.location)
  else if(b.ownerEmail.toLowerCase()!==home.ownerEmail.toLowerCase())refuse('owner balance',b.externalId,'Balance owner does not match the listing owner.',b.location)
  else{balanceIds.add(b.externalId);balances.push(b)}
 }
 const total=balances.reduce((sum,b)=>sum+BigInt(b.amountCents),0n)
 need(total>=BigInt(Number.MIN_SAFE_INTEGER)&&total<=BigInt(Number.MAX_SAFE_INTEGER),'Accepted opening balances exceed the supported exact money range',422)
 plan.balances=balances
 for(const home of homes){
  if(!balances.some(b=>b.listingId===home.externalId))refuse('missing balance',home.externalId,'No verified opening owner balance supplied for this listing. Supply an explicit USD balance, including zero, or explain the missing balance before sign-off.',home.location)
 }
 need(plan.homes.length>0||!!plan.members?.length||plan.refusals.length>0,'No listings or reservations were found in these exports',422)
 return plan
}
