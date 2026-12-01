import { homeSettings } from '../homes'
import {
 approveBackupEntry, backupWindow, canRepairLock, currentBackup, lockFailure, reportLockFailure, stayCheckout,
} from '../locks/backup'
import type { Booking, State } from '../model'
import { hasAction } from '../permissions/policy'
import { area, form, hidden, h, manager, select, memberName } from '../ui/shared'

export function backupEntryPanel(s: State, booking: Booking, day: string) {
 if (!manager(s) || !hasAction(s.actor, reportLockFailure) && !hasAction(s.actor, approveBackupEntry)) return ''
 const settings = homeSettings(s, booking.propertyId)
 if (booking.restorePaused || booking.guestErasedAt || Date.now() >= stayCheckout(booking, settings)) return ''
 const { failure, task } = lockFailure(s, booking)
 const page = 'readiness?from=' + day
 const stay = hidden('bookingId', booking.id) + hidden('revision', booking.revision)
 if (!failure) {
  if (!hasAction(s.actor, reportLockFailure)) return ''
  const assignees = s.members.filter(member => canRepairLock(member, booking.propertyId))
  const report = assignees.length
   ? form(reportLockFailure, page, stay + select('assigneeId', 'Assign repair to', assignees.map(m => [m.id, m.name])) +
     area('note', 'What happened at the lock?', '', 'maxlength="1000"'), 'Report lock failure')
   : '<p>Add an active maintenance assignee with access to this home under Properties &amp; people.</p>'
  return `<details><summary>Report a failed lock</summary>${report}</details>`
 }
 if (!task) return ''
 const assigned = task.assigneeId ? ` · Assigned to ${h(memberName(s, task.assigneeId))}` : ' · Needs an assignee'
 const repair = `<p><a href="/app/maintenance#task-${h(task.id)}">Repair failed entry lock</a> · ${task.status === 'closed' ? 'Repair closed' : 'Repair open' + assigned}</p>`
 if (task.status === 'closed') return `<details><summary>Failed entry lock</summary>${repair}</details>`
 const approved = currentBackup(failure, booking, settings)
 const status = approved
  ? '<p>Backup entry approved. The verified guest can see it after their access checks pass. The repair stays open.</p>'
  : '<p>Backup entry needs approval for this stay.</p>'
 const approval = hasAction(s.actor, approveBackupEntry)
  ? form(approveBackupEntry, page, stay + hidden('failureRevision', failure.revision) +
    hidden('window', backupWindow(booking, settings)) + area('instructions', 'Backup entry instructions for this guest', '', 'maxlength="2000"'),
    approved ? 'Approve replacement instructions' : 'Approve backup entry')
  : ''
 return `<details open><summary>Backup entry</summary>${repair}${status}${approval}</details>`
}
