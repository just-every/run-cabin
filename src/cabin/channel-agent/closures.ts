import { sharesCapacity } from '../capacity'
import { restorationPaused } from '../connections/guard'
import type { Context, Data } from '../model'
import { load, mutate, RECORDS_CHANGED, SYSTEM } from '../storage'
import { holdsNights } from './queue'
import { save } from './store'
import { ACTION, PROFILE, closureConfirmedAt, closureStart, type Action, type ClosureException } from './types'

export const CLOSURE_CRON = '* * * * *'
const DEADLINE_MS = 120_000
const deadline = (a: Action) => Date.parse(closureStart(a)) + DEADLINE_MS

async function openException(c: Context, reason: ClosureException['reason']): Promise<ClosureException> {
 const owner = await c.db.prepare("SELECT id,display_name AS name FROM oa_operators WHERE role='owner' AND status='active' LIMIT 1")
  .first<{id:string;name:string}>()
 return { reason, assignedTo:owner?.id ?? 'installation-owner', assignedName:owner?.name || 'Installation owner', openedAt:c.now }
}

/** A late receipt records the breach even if it arrives before the next sweep. */
export async function recordClosureReceipt(c: Context, action: Action) {
 const confirmedAt = closureConfirmedAt(action)
 if (!confirmedAt) return
 if (!action.closureException && Date.parse(confirmedAt)>deadline(action)) {
  action.closureException = {...await openException(c,'overdue'),openedAt:confirmedAt}
 }
 if (action.closureException && !action.closureException.resolvedAt) {
  action.closureException.resolvedAt = confirmedAt
  action.closureException.resolution = 'confirmed'
 }
}

type ClosureUpdate = { action:Action; reason:ClosureException['reason']|'released' }

async function candidates(db: D1Database, now: string, data?: Data) {
 const { results } = await db.prepare(`SELECT a.data, json_extract(p.data,'$.status') AS profileStatus
  FROM cb_records a LEFT JOIN cb_records p ON p.kind=? AND p.id=json_extract(a.data,'$.profileId')
  WHERE a.kind=? AND json_extract(a.data,'$.kind')='close' AND json_extract(a.data,'$.status')!='succeeded'
  AND json_extract(a.data,'$.closureException.resolvedAt') IS NULL AND (
   json_extract(a.data,'$.closureException.openedAt') IS NOT NULL
   OR json_extract(a.data,'$.status') IN ('failed','uncertain','needs_you')
   OR json_extract(p.data,'$.status')='disconnected'
   OR (json_extract(a.data,'$.status') IN ('queued','running')
       AND coalesce(json_extract(a.data,'$.inventoryCommittedAt'),json_extract(a.data,'$.createdAt'))<?)
  )`).bind(PROFILE,ACTION,new Date(Date.parse(now)-DEADLINE_MS).toISOString()).all<{data:string;profileStatus:string|null}>()
 if (!results.length) return []
 data ??= await load(db)
 const current = data, bookings = new Map(current.bookings.map(b=>[b.id,b]))
 return results.flatMap<ClosureUpdate>(row=>{
  const action = JSON.parse(row.data) as Action
  const booking = bookings.get(action.bookingId ?? '')
  const stillRequired = booking && holdsNights(booking) && booking.end.slice(0,10)>now.slice(0,10)
   && sharesCapacity(current,booking.propertyId,action.propertyId) && (booking.propertyId!==action.propertyId || booking.channel!==action.channel)
   && booking.start.slice(0,10)===action.start && booking.end.slice(0,10)===action.end
  if (!stillRequired) return action.closureException ? [{action,reason:'released' as const}] : []
  if (action.closureException) return []
  const reason = row.profileStatus==='disconnected' ? 'disconnected'
   : ['failed','uncertain','needs_you'].includes(action.status) ? 'unconfirmed' : 'overdue'
  return [{action,reason}]
 })
}

/** Retry a rejected database transaction without repeating a browser effect. */
export async function retryClosureConflict<T>(write: () => Promise<T>) {
 try { return await write() }
 catch (error) {
  if (error instanceof Error && error.message===RECORDS_CHANGED) return write()
  throw error
 }
}

export async function sweepClosureExceptions(db: D1Database) {
 await retryClosureConflict(async ()=>{
  if (await restorationPaused(db) || !(await candidates(db,new Date().toISOString())).length) return
  await mutate(db,SYSTEM,'channelAgent.closureExceptions',async c=>{
   for (const {action,reason} of await candidates(db,c.now,c.data)) {
    if (reason==='released') {
     action.closureException!.resolvedAt = c.now
     action.closureException!.resolution = 'released'
    } else {
     action.closureException = await openException(c,reason)
    }
    save(c,ACTION,action)
   }
  },()=>false)
 })
}
