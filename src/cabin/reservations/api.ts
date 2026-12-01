import { type Actor, type Booking, integer, need } from '../model'
import { requireAction, requireProperty } from '../permissions/policy'
import { assertLive } from '../storage'
import { createApiReservation } from './commands'

export const reservationApiPath='/api/cabin/v1'
const routes=/^\/api\/cabin\/v1\/properties\/([\w-]+)\/reservations(?:\/([\w-]+))?$/
const manual="kind='bookings' AND json_extract(data,'$.propertyId')=? AND json_extract(data,'$.kind')='stay' AND json_extract(data,'$.channel')='direct' AND json_extract(data,'$.lifecycle.method')='manual'"
const strings=['sourceId','guestName','guestEmail','guestPhone','arrivalTime','start','end','policyName','freeUntil']
const integers=['rentCents','feesCents','taxCents','retainedBps','noShowBps']

function reservation(booking:Booking) {
 return {id:booking.id,propertyId:booking.propertyId,start:booking.start,end:booking.end,status:booking.status,sourceId:booking.lifecycle!.sourceId}
}

export async function reservationApi(request:Request,db:D1Database,actor:Actor,url:URL,readBody:()=>Promise<Record<string,unknown>>) {
 const route=url.pathname.match(routes)
 need(route,'Not found',404)
 const [,propertyId,id]=route
 requireProperty(actor,propertyId)
 if(request.method==='POST'){
  need(!id,'Method not allowed',405)
  requireAction(actor,'reservation.create')
  const key=request.headers.get('idempotency-key')
  need(key&&/^[\x21-\x2b\x2d-\x7e]{1,128}$/.test(key),'Provide an Idempotency-Key of 1 to 128 visible ASCII characters, excluding commas')
  need(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()==='application/json','Send an application/json body',415)
  const input=await readBody()
  for(const [field,value] of Object.entries(input)){
   need(strings.includes(field)||integers.includes(field),`Unknown reservation field: ${field}`)
   need(strings.includes(field)?typeof value==='string':Number.isSafeInteger(value),`Invalid value for ${field}`)
  }
  const {booking,created}=await createApiReservation(db,actor,propertyId,key,input)
  const location=`${reservationApiPath}/properties/${propertyId}/reservations/${booking.id}`
  return {value:reservation(booking),status:created?201:200,location}
 }
 requireAction(actor,'reservations:read')
 if(id){
  const row=await db.prepare(`SELECT data FROM cb_records WHERE ${manual} AND id=?`).bind(propertyId,id).first<{data:string}>()
  await assertLive(db,actor)
  need(row,'Reservation not found',404)
  return {value:reservation(JSON.parse(row.data)),status:200}
 }
 const rawLimit=url.searchParams.get('limit')??'50',after=url.searchParams.get('after')??''
 need(/^\d+$/.test(rawLimit),'Choose a limit from 1 to 100')
 const limit=integer(Number(rawLimit),'limit',1,100)
 need(!after||/^[\w-]{1,100}$/.test(after),'Invalid pagination cursor')
 const {results}=await db.prepare(`SELECT id,data FROM cb_records WHERE ${manual} AND id>? ORDER BY id LIMIT ?`)
  .bind(propertyId,after,limit+1).all<{id:string;data:string}>()
 await assertLive(db,actor)
 return {value:{reservations:results.slice(0,limit).map(row=>reservation(JSON.parse(row.data))),next:results.length>limit?results[limit-1].id:null},status:200}
}
