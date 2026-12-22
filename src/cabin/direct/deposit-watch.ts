import type { Bindings } from '../../auth.server'
import { type Actor, type Booking, type Context, manager, need, newId, text } from '../model'
import { mutate } from '../storage'
import { dateLabel, timeLabel, activeDeposit } from './presentation'
import { DIRECT_SYSTEM, saveStay, stay } from './store'
import type { DirectStay } from './types'

/** Why the clock must not release this hold, in words the owner reads. */
export const holdKept = (b: Pick<Booking, 'notBack'> | undefined, s: Pick<DirectStay, 'depositKeep'>) =>
 b?.notBack ? 'the guest or item is recorded as not back' : s.depositKeep ? 'a damage claim is open' : undefined

type Stage = NonNullable<DirectStay['depositWatch']>['stage']
function stage(b: Booking | undefined, s: DirectStay, now: number): Stage | undefined {
 if (!holdKept(b, s) || !s.deposit || s.deposit.action) return undefined
 if (s.deposit.status === 'canceled') return 'ended'
 if (s.deposit.status !== 'requires_capture') return undefined
 return s.deposit.expiresAt && Date.parse(s.deposit.expiresAt) - now <= 24 * 3_600_000 ? 'ending' : 'kept'
}
function describe(c: Context, b: Booking, s: DirectStay, at: Stage) {
 const d = s.deposit!, home = c.data.properties.find(p => p.id === s.propertyId)?.name ?? 'this home'
 const what = `damage hold of USD ${(d.amountCents / 100).toFixed(2)} for ${home}, ${dateLabel(s.start)} to ${dateLabel(s.end)} (reservation ${s.bookingId})`
 const until = d.expiresAt ? timeLabel(d.expiresAt, s.timeZone) : undefined
 if (at === 'ended') return `The ${what} has ended at the card processor. It secures nothing now; agree any charge with the guest directly.`
 return `The ${what} is not released by the clock because ${holdKept(b, s)}. ` + (until ? `The card processor ends the hold itself on ${until}; after that it secures nothing.` : 'The card processor did not report when the hold ends, so check it in Stripe today.') + ' Before then charge what is owed or release the hold under Direct bookings (/app/direct).'
}
export function closeWatch(c: Context, s: DirectStay) {
 const task = c.data.tasks.find(t => t.id === s.depositWatch?.taskId)
 if (task?.status === 'open') Object.assign(task, { status: 'closed', closedBy: c.actor.id, closedAt: c.now, closeNote: 'The damage hold no longer needs a decision', revision: newId() })
 delete s.depositWatch
}
/** Tells the owner by email, and people and the agent through a task, once per stage: when the hold is kept, in its last day, and if it ran out. */
export async function watchDeposit(env: Bindings, s: DirectStay) {
 const saved = await env.DB.prepare('SELECT data FROM cb_records WHERE id=?').bind(s.bookingId).first<{ data: string }>()
 const booking: Booking | undefined = saved ? JSON.parse(saved.data) : undefined, next = stage(booking, s, Date.now())
 const known = s.depositWatch?.depositId === s.deposit?.id ? s.depositWatch?.stage : undefined
 if (next !== known || !next && s.depositWatch) await mutate(env.DB, DIRECT_SYSTEM, 'direct.deposit.watch', async c => {
  const row = await stay(c.db, s.id), b = c.data.bookings.find(b => b.id === row.bookingId), now = stage(b, row, Date.parse(c.now))
  if (!b || !now) { closeWatch(c, row); saveStay(c, row); return }
  const owner = await c.db.prepare("SELECT id,email FROM oa_operators WHERE role='owner' AND status='active' ORDER BY id LIMIT 1").first<{ id: string; email: string }>()
  need(owner, 'Restore the installation owner before following up damage holds', 409)
  const note = describe(c, b, row, now), title = now === 'ended' ? 'A damage hold ran out' : 'Decide on a damage hold before it ends'
  let task = c.data.tasks.find(t => t.id === row.depositWatch?.taskId && t.status === 'open')
  if (task) Object.assign(task, { title, note, revision: newId() })
  else {
   task = { id: newId(), revision: newId(), propertyId: row.propertyId, turnoverId: null, title, note, blocking: false, assigneeId: owner.id, status: 'open', photos: [], raisedBy: c.actor.id, raisedByName: 'Cabin payments', raisedAt: c.now, closedBy: null, closedAt: null, closeNote: '', closePhotos: [], notified: null }
   c.data.tasks.push(task)
  }
  c.data.notices.push({ id: newId(), revision: newId(), propertyId: row.propertyId, memberId: owner.id, email: owner.email, kind: 'payment', recordId: task.id, subject: title, text: note, status: 'pending', detail: null, createdAt: c.now, sentAt: null, ...(now === 'kept' ? {} : { priority: 'urgent' as const }) })
  row.depositWatch = { depositId: row.deposit!.id, stage: now, taskId: task.id }
  saveStay(c, row)
 })
 return !!holdKept(booking, s)
}
/** An open claim stops the clock; charging the damage or releasing the hold ends it. */
export async function keepDeposit(env: Bindings, actor: Actor, id: string, input: Record<string, unknown>) {
 manager(actor)
 const reason = text(input.reason, 'what the damage claim is about', 1000)
 const row = await mutate(env.DB, actor, 'direct.deposit.keep', async c => {
  const row = await stay(c.db, id)
  need(!row.restored && activeDeposit(row) && !row.deposit?.action, 'No active authorization is available', 409)
  row.depositKeep = { at: c.now, by: actor.id, reason }
  saveStay(c, row)
  return row
 })
 await watchDeposit(env, row)
 return stay(env.DB, id)
}
