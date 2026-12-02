import type { Inventory } from './provider-records'
import type { Normalized } from './providers'
export interface Totals { reservations:number; futureNights:number; ownerBalanceCents:number }
export const futureNights = (stays:{start:string;end:string;status:string}[],asOf:string) => stays.filter(s=>s.status==='confirmed'&&s.end>asOf).reduce((n,s)=>n+Math.max(0,(Date.parse(s.end)-Date.parse(s.start>asOf?s.start:asOf))/86400000),0)
export function comparison(source:Totals,destination:Totals){
 const differences=(Object.keys(source) as (keyof Totals)[]).filter(metric=>source[metric]!==destination[metric]).map(metric=>({metric,source:source[metric],destination:destination[metric]}))
 return {source,destination,differences,matched:differences.length===0}
}
export function plannedTotals(plan:Normalized):Totals{return {reservations:plan.stays.length,futureNights:futureNights(plan.stays,plan.asOf),ownerBalanceCents:Number(plan.balances.reduce((n,b)=>n+BigInt(b.amountCents),0n))}}
export async function importedTotals(db:D1Database,id:string,plan:Normalized):Promise<Totals>{
 const bookings=await db.prepare("SELECT data FROM cb_records WHERE kind='bookings' AND id GLOB ?").bind(`${id}:stay:*`).all<{data:string}>()
 const balances=await db.prepare('SELECT COALESCE(SUM(amount_cents),0) AS cents FROM cb_opening_balances WHERE movein_id=?').bind(id).first<{cents:number}>()
 return {reservations:bookings.results.length,futureNights:futureNights(bookings.results.map(row=>JSON.parse(row.data)),plan.asOf),ownerBalanceCents:balances!.cents}
}

export async function providerReceipt(db:D1Database,id:string,status:string,plan:Normalized,inventory:Inventory|null){
 const counts=plan.sourceCounts!
 const planned={owners:plan.owners?.length??0,homes:plan.homes.length,reservations:plan.stays.length,guestContacts:plan.guests.length,
  members:plan.members?.length??0,balances:plan.balances.length,links:plan.homes.reduce((n,home)=>n+home.links.length,0)}
 let carried=planned
 if(status==='undone'){
  carried={owners:0,homes:0,reservations:0,guestContacts:0,members:0,balances:0,links:0}
 }else if(status!=='review'){
  const ids=JSON.stringify((inventory?.properties??[]).map(p=>(p as {id:string}).id))
  const linkIds=JSON.stringify((inventory?.records??[]).filter(r=>r.kind==='connections').map(r=>r.id))
  const memberIds=JSON.stringify((inventory?.members??[]).map(m=>m.member.id))
  const [result]=await db.batch<typeof carried>([
   db.prepare(`SELECT
    (SELECT COUNT(DISTINCT lower(owner_email)) FROM cb_properties WHERE id IN (SELECT value FROM json_each(?)) AND lower(owner_email) IN (SELECT value FROM json_each(?))) AS owners,
    (SELECT COUNT(*) FROM cb_properties WHERE id IN (SELECT value FROM json_each(?))) AS homes,
    (SELECT COUNT(*) FROM cb_records WHERE kind='bookings' AND id GLOB ?) AS reservations,
    (SELECT COUNT(*) FROM cb_records WHERE kind='guests' AND json_extract(data,'$.bookingId') GLOB ? AND json_extract(data,'$.erasedAt') IS NULL) AS guestContacts,
    (SELECT COUNT(*) FROM cb_members WHERE id IN (SELECT value FROM json_each(?))) AS members,
    (SELECT COUNT(*) FROM cb_opening_balances WHERE movein_id=?) AS balances,
    (SELECT COUNT(*) FROM cb_records WHERE kind='connections' AND id IN (SELECT value FROM json_each(?))) AS links`)
    .bind(ids,JSON.stringify((plan.owners??[]).map(o=>o.email)),ids,`${id}:stay:*`,`${id}:stay:*`,memberIds,id,linkIds),
  ])
  carried=result.results[0]
 }
 const refusalKind={owners:'owner',homes:'home',reservations:'reservation',guestContacts:'guest',members:'member',balances:'balance',links:'link'} as const
 const refusalsByKind=new Map<string,number>()
 for(const row of plan.refusals){
  const kind=row.kind==='owner balance'?'balance':row.kind
  refusalsByKind.set(kind,(refusalsByKind.get(kind)??0)+1)
 }
 const receipt=Object.fromEntries(Object.entries(refusalKind).map(([key, kind])=>{
  const entity=key as keyof typeof planned
  return [key,{in:counts[entity],carried:carried[entity],reportedNotCarried:Math.min(Math.max(0,counts[entity]-planned[entity]),refusalsByKind.get(kind)??0)}]
 }))
 for(const kind of ['task','contact','unrecognized']){
  const rows=refusalsByKind.get(kind)
  if(rows)receipt[kind]={in:rows,carried:0,reportedNotCarried:rows}
 }
 const differences=Object.entries(receipt).flatMap(([entity,count])=>{
  const gap=count.in-count.carried-count.reportedNotCarried
  return gap===0?[]:[{entity,gap,reason:'The available saved rows and recorded source refusals no longer account for the export.'}]
 })
 return {differences,state:status==='review'?'planned':'saved',counts:receipt,refusals:plan.refusals,omissions:plan.omissions??[]}
}
