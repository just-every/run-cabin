import { homeSettings } from './homes'
import { need, type Actor } from './model'
import { hasAction, permitsProperty } from './permissions/policy'
import { assertLive, load } from './storage'
import { windowText } from './ui/ops'

export async function androidTurnovers(db: D1Database, actor: Actor, id?: string) {
  need(actor.role === 'cleaner' && actor.memberId && (!actor.scope || actor.scope.pmsRole === 'cleaner'),
    'Cleaner access required', 403)
  const data = await load(db)
  const jobs = data.turnovers.filter(job => job.cleanerId === actor.memberId &&
    permitsProperty(actor, job.propertyId) && (job.status === 'approved' || job.status === 'completed') &&
    (!job.dispatch || job.dispatch.acceptedBy === actor.memberId) && (!id || job.id === id))
  jobs.sort((a, b) => (a.windowStart ?? a.dueDate).localeCompare(b.windowStart ?? b.dueDate))
  const turnovers = jobs.map(job => {
    const home = homeSettings(data, job.propertyId)
    return {
      id: job.id, revision: job.revision, bookingRevision: job.bookingRevision,
      home: data.properties.find(property => property.id === job.propertyId)?.name ?? 'Home',
      address: home.address, timeZone: home.timeZone, window: windowText(job),
      checklist: job.checklist, photosRequired: job.photosRequired ?? 1,
      status: job.status, canComplete: job.status === 'approved' && hasAction(actor, 'turnover.complete'),
    }
  })
  await assertLive(db, actor)
  if (id) {
    need(turnovers[0], 'Turnover not found', 404)
    return { turnover: turnovers[0] }
  }
  return { turnovers }
}
