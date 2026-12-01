import { maintenanceSettings } from '../customization'
import type { Task, Property } from '../model'
import { csvCell } from '../statements'

const taskCategory = maintenanceSettings.category
const categories = taskCategory?.options ?? {}

export function taskCategoryLabel(id: string) {
 return Object.hasOwn(categories, id) ? categories[id] : id
}

export function filterTasks(tasks: Task[], category: string | null) {
 return category ? tasks.filter(task => task.work?.category === category) : tasks
}

export function maintenanceCsv(tasks: Task[], properties: Property[]) {
 const names = new Map(properties.map(property => [property.id, property.name]))
 const includeCategory = !!taskCategory || tasks.some(task => !!task.work?.category)
 const rows = [
  [maintenanceSettings.location ?? 'Property', 'Task', ...(includeCategory ? [taskCategory?.label ?? 'Category'] : []), 'Status', 'Blocking', 'Reported at (UTC)'],
  ...tasks.map(task => [
   names.get(task.propertyId) ?? task.propertyId, task.title,
   ...(includeCategory ? [task.work?.category ? taskCategoryLabel(task.work.category) : ''] : []),
   task.status, task.blocking ? 'Yes' : 'No', task.raisedAt,
  ]),
 ]
 return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
