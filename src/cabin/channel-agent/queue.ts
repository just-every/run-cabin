import { sharesCapacity } from '../capacity'
import { newId,query,type Booking,type Context } from '../model'
import { rows } from './store'
import { PROFILE,ACTION,type Profile,type Action } from './types'
export const holdsNights=(b:Booking)=>b.status==='confirmed'&&!b.cancelled&&!b.restorePaused
/** Part of the guarded booking commit: includes iCal, direct checkout and host reservations. */
export async function queueChannelClosures(c:Context,actionName:string){
 const profiles=(await rows<Profile>(c.db,PROFILE)).filter(p=>p.status!=='disconnected')
 if(!profiles.length)return
 const existing=new Set((await c.db.prepare('SELECT id FROM cb_records WHERE kind=?').bind(ACTION).all<{id:string}>()).results.map(r=>r.id))
 const before=new Map(c.before.bookings.map(b=>[b.id,b]))
 for(const p of profiles)for(const b of c.data.bookings){
  const start=b.start.slice(0,10),end=b.end.slice(0,10)
  if(!sharesCapacity(c.data,b.propertyId,p.propertyId)||(b.propertyId===p.propertyId&&b.channel===p.channel)||!holdsNights(b)||end<=c.now.slice(0,10))continue
  const previous=before.get(b.id)
  const changed=!previous||!holdsNights(previous)||previous.propertyId!==b.propertyId||previous.start.slice(0,10)!==start||previous.end.slice(0,10)!==end
  const id=`channel-close:${p.id}:${p.generation}:${b.id}:${start}:${end}`
  if(existing.has(id))continue;existing.add(id)
  const a:Action={...(c.actor.role==='system'?{}:{authority:structuredClone(c.actor),authorityAction:actionName}),id,profileId:p.id,channel:p.channel,propertyId:p.propertyId,kind:'close',bookingId:b.id,start,end,status:'queued',attempts:0,createdAt:c.now,nextAt:c.now,...(changed?{inventoryCommittedAt:c.now}:{})}
  c.queries.push(query('INSERT INTO cb_records(kind,id,revision,data) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING',ACTION,id,newId(),JSON.stringify(a)))
 }
}
