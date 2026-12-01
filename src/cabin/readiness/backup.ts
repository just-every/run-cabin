import type { Bindings } from '../../auth.server'
import { homeSettings } from '../homes'
import { backupPurpose, backupWindow, canRepairLock, lockFailure, reportLockFailure, type LockFailure } from '../locks/backup'
import { createMaintenanceTask } from '../maintenance'
import { exact, manager, need, newId, text, type Actor } from '../model'
import { requireAction, requireProperty } from '../permissions/policy'
import { seal } from '../seal'
import { mutate } from '../storage'
import { checkoutInstant } from '../turnover-window'

export async function backupEntryCommand(env: Bindings, actor: Actor, name: string, input: Record<string, unknown>) {
 manager(actor)
 requireAction(actor, name)
 return mutate(env.DB, actor, name, async c => {
  const bookingId = text(input.bookingId, 'arrival')
  const booking = c.data.bookings.find(row => row.id === bookingId && row.status === 'confirmed' &&
   (row.kind ?? 'stay') === 'stay' && !row.guestErasedAt && !row.restorePaused)
  need(booking, 'Arrival not found', 404)
  requireProperty(actor, booking.propertyId)
  exact(booking, input.revision)
  const settings = homeSettings(c, booking.propertyId)
  need(Date.parse(c.now) < checkoutInstant(settings, booking), 'This stay has already checked out', 409)
  const { failure, task } = lockFailure(c.data, booking)

  if (name === reportLockFailure) {
   // Only a form opened after the previous repair closed can start a new repair.
   if (failure && (task?.status !== 'closed' || task.id !== input.previousTaskId)) {
    return { id: failure.id, revision: failure.revision, taskId: failure.taskId }
   }
   const assignee = c.data.members.find(row => row.id === input.assigneeId && canRepairLock(row, booking.propertyId))
   need(assignee, 'Choose an active maintenance assignee with access to this home')
   const reporter = c.data.members.find(row => row.id === actor.memberId)?.name ?? 'The owner'
   const repair = await createMaintenanceTask(c, booking.propertyId, null, {
    title: 'Repair failed entry lock', note: text(input.note, 'observed lock failure', 1000), blocking: true,
   }, reporter, assignee.id)
   const reported: LockFailure = failure ?? { id: newId(), revision: newId(), propertyId: booking.propertyId, bookingId, taskId: repair.id }
   if (failure) {
    failure.previousTaskIds = [...failure.previousTaskIds ?? [], failure.taskId]
    failure.taskId = repair.id
    failure.revision = newId()
   } else c.data.lockFailures.push(reported)
   c.entityId = reported.id
   return { id: reported.id, revision: reported.revision, taskId: repair.id }
  }

  need(failure && task?.status === 'open', 'Report an unresolved lock failure before approving backup entry', 409)
  exact(failure, input.failureRevision)
  need(input.window === backupWindow(booking, settings), 'The stay’s access window changed. Reload before approving.', 409)
  const instructions = text(input.instructions, 'guest backup entry instructions', 2000)
  failure.approval = {
   bookingRevision: booking.revision, window: backupWindow(booking, settings), by: actor.id, at: c.now,
   bodySealed: await seal(env.SESSION_SECRET, backupPurpose(failure), instructions),
  }
  failure.revision = newId()
  c.entityId = failure.id
  return { id: failure.id, revision: failure.revision, taskId: failure.taskId }
 })
}
