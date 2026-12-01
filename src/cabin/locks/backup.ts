import { instant } from '../clock'
import { homeSettings } from '../homes'
import type { Booking, Context, Data, HomeSettings, Member } from '../model'
import { newId } from '../model'

export interface LockFailure {
 id: string
 revision: string
 propertyId: string
 bookingId: string
 taskId: string
 approval?: {
  bookingRevision: string
  window: string
  by: string
  at: string
  bodySealed: string
 }
}

export const reportLockFailure = 'readiness.lock.report'
export const approveBackupEntry = 'readiness.lock.approve'
export const lockReadinessAction = (name: string) => name === reportLockFailure || name === approveBackupEntry

export function canRepairLock(member: Member, propertyId: string) {
 const scope = member.scope
 return member.active && (!scope ||
  (scope.propertyIds.includes('*') || scope.propertyIds.includes(propertyId)) &&
  ['*', 'work.complete', 'task.close'].some(action => scope.actions.includes(action)))
}

export const stayCheckout = (booking: Booking, settings: HomeSettings) =>
 instant(`${booking.end.slice(0, 10)}T${booking.departureTime ?? settings.checkOutTime}`, settings.timeZone)

export const backupWindow = (booking: Booking, settings: HomeSettings) => JSON.stringify([
 booking.start, booking.end, booking.arrivalTime ?? settings.checkInTime,
 booking.departureTime ?? settings.checkOutTime, settings.timeZone,
])

export const backupPurpose = (failure: LockFailure) => 'lock-backup:' + failure.id

export function lockFailure(data: Pick<Data, 'lockFailures' | 'tasks'>, booking: Booking) {
 const failure = data.lockFailures.find(row => row.bookingId === booking.id && row.propertyId === booking.propertyId)
 const task = failure && data.tasks.find(task => task.id === failure.taskId && task.propertyId === failure.propertyId)
 return { failure, task }
}

export function currentBackup(failure: LockFailure, booking: Booking, settings: HomeSettings) {
 const approval = failure.approval
 return approval && approval.bookingRevision === booking.revision && approval.window === backupWindow(booking, settings)
  ? approval : undefined
}

/** Retire the saved access details when the stay or the need for backup changes. */
export function retireBackupEntries(c: Context) {
 for (const failure of c.data.lockFailures) {
  if (!failure.approval) continue
  const booking = c.data.bookings.find(row => row.id === failure.bookingId)
  const task = c.data.tasks.find(row => row.id === failure.taskId)
  const settings = homeSettings(c, failure.propertyId)
  if (booking?.status === 'confirmed' && !booking.guestErasedAt && !booking.restorePaused &&
      booking.propertyId === failure.propertyId && task?.status === 'open' &&
      Date.parse(c.now) < stayCheckout(booking, settings) && currentBackup(failure, booking, settings)) continue
  delete failure.approval
  failure.revision = newId()
 }
}
