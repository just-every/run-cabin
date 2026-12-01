import type { Property, Task } from '../model'
import { csvCell } from '../statements'
import { serviceReferenceLabel, serviceReferenceLimit } from './defaults'

export function referenceQuery(value: string | null) {
 return serviceReferenceLabel ? (value ?? '').trim().slice(0, serviceReferenceLimit) : ''
}

export function matchingTasks<T extends Pick<Task, 'serviceReference'>>(tasks: T[], query: string) {
 const term = query.toLowerCase()
 return term ? tasks.filter(t => t.serviceReference?.toLowerCase().includes(term)) : tasks
}

/** Accept the already authorized task and property views used by Maintenance. */
export function referenceCsv(tasks: Task[], properties: Pick<Property, 'id' | 'name'>[]) {
 const names = new Map(properties.map(p => [p.id, p.name]))
 const rows = [['Task ID', 'Property', 'Task', 'Status', serviceReferenceLabel],
  ...tasks.map(t => [t.id, names.get(t.propertyId) ?? '', t.title, t.status, t.serviceReference ?? ''])]
 return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
