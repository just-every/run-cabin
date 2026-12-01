import { taskCategoryField, workOrderPanel } from '../work-orders/ui'
import { maintenanceSettings } from '../customization'
import { filterTasks, taskCategoryLabel } from '../work-orders/register'
import { h, heading, panel, form, hidden, empty, propertyName, memberName, manager } from './shared'
import { chip, photos, noticeLine, choose, photoInput, address, atHome } from './ops'
import { homeSettings } from '../homes'
import { isLockRepair } from '../locks/backup'
import { hasAction } from '../permissions/policy'
import type { State, Task } from '../model'
// Broken things become tasks with photos, assigned to a person and closed with
// what was done. Open blocking tasks keep a home off the ready list.
const people = (s: any) => s.members.filter((m: any) => m.active).map((m: any) => [m.id, `${m.name} (${m.role})`] as [string, string])
const taskCategory = maintenanceSettings.category
const blockingLabel = maintenanceSettings.blockingLabel ?? 'Blocks the next arrival'
function card(s: State, t: Task) {
  const mine = s.actor.memberId && t.assigneeId === s.actor.memberId, open = t.status === 'open'
  const lockRepair = isLockRepair(s,t)
  const assignees = lockRepair ? s.lockRepairAssignees.find(row=>row.propertyId===t.propertyId)?.choices ?? [] : people(s)
  const blocking = lockRepair ? '' : `<label class="check"><input type="checkbox" name="blocking" value="on"${t.blocking ? ' checked' : ''}> ${h(blockingLabel)}</label>`
  const assign = open && !t.work?.accepted && manager(s) && hasAction(s.actor,'task.assign') ? form('task.assign', 'maintenance', hidden('id', t.id) + hidden('revision', t.revision) + choose('assigneeId', t.assigneeId ? 'Reassign to' : 'Assign to', assignees, t.assigneeId, 'Choose…', 'required') + blocking, t.assigneeId ? 'Save and email' : 'Assign and email', 'class="inline"') : ''
  return `<article class="record task" id="task-${h(t.id)}"><div class="record-title"><h3>${h(t.title)}</h3>${open ? chip(t.blocking ? maintenanceSettings.blockingStatus ?? 'Open · blocks arrival' : 'Open', t.blocking ? 'bad' : 'wait') : chip('Closed', 'good')}</div>
  <p><strong>${h(propertyName(s, t.propertyId))}</strong> · ${address(s, t.propertyId)}</p>
  ${t.work?.category ? `<p>${h(taskCategory?.label ?? 'Category')}: ${h(taskCategoryLabel(t.work.category))}</p>` : ''}
  <p class="muted">Reported by ${h(t.raisedByName)} · ${h(atHome(s, t.propertyId, t.raisedAt))}${t.turnoverId ? ' · from a turnover' : ''}</p>
  ${t.note ? `<p>${h(t.note)}</p>` : ''}${photos(t.photos, `Photo of ${t.title}`)}
  ${open ? `<p>${t.assigneeId ? `Assigned to <strong>${h(mine ? 'you' : memberName(s, t.assigneeId))}</strong>` : '<strong>Nobody assigned yet.</strong>'}</p>${manager(s) ? noticeLine(s, t.id, t.assigneeId) : ''}` : `<p>Closed ${h(atHome(s, t.propertyId, t.closedAt))}${t.closeNote ? ` · ${h(t.closeNote)}` : ''}</p>${photos(t.closePhotos, `Photo of the fix for ${t.title}`)}`}
  ${assign}${workOrderPanel(s,t)}${!manager(s)?`<details><summary>Report another problem</summary>${form('task.raise','maintenance',hidden('sourceTaskId',t.id)+'<label>What is wrong<input name="title" required maxlength="120"></label>'+taskCategoryField()+photoInput('Photos of the problem',1,6),'Report problem','enctype="multipart/form-data" data-photos')}</details>`:''}</article>`
}
export function maintenance(s: any, category: string | null = null) {
  const allTasks: Task[] = s.tasks
  const tasks = filterTasks(allTasks, category)
  const open = tasks.filter(t => t.status === 'open').sort((a, b) => Number(b.blocking) - Number(a.blocking) || a.raisedAt.localeCompare(b.raisedAt))
  const closed = tasks.filter(t => t.status === 'closed').sort((a, b) => b.closedAt!.localeCompare(a.closedAt!))
  const options = new Map(Object.entries(taskCategory?.options ?? {}))
  for (const task of allTasks) {
    const id = task.work?.category
    if (id && !options.has(id)) options.set(id, id)
  }
  const search = options.size ? `<form method="get" action="/app/maintenance" class="inline">${choose('category', taskCategory?.label ?? 'Category', [...options], category, 'All categories')}<button type="submit">Filter tasks</button></form>` : ''
  const clear = category ? '<p><a href="/app/maintenance">Clear category filter</a></p>' : ''
  if (!manager(s)) return heading('Maintenance', maintenanceSettings.title ?? 'Things to fix', 'Tasks assigned to you, the problems you reported and work you are assigned to inspect. Follow the work order for required evidence and inspection.') + panel('Open', search + clear + (open.map(t => card(s, t)).join('') || empty('No matching open tasks.'))) + (closed.length ? panel('Closed', closed.map(t => card(s, t)).join('')) : '')
  const homes = s.properties.map((p: any) => [p.id, `${p.name}${homeSettings(s, p.id).maintenanceId ? ` · ${memberName(s, homeSettings(s, p.id).maintenanceId!)}` : ''}`] as [string, string])
  const add = s.properties.length ? form('task.raise', 'maintenance',
    choose('propertyId', maintenanceSettings.location ?? 'Home', homes, null, maintenanceSettings.locationPrompt ?? 'Choose a home…', 'required')
    + `<label>What is wrong<input name="title" required maxlength="120" placeholder="${h(maintenanceSettings.taskExample ?? 'Hot tub heater not working')}"></label>`
    + taskCategoryField()
    + '<label>Details (optional)<textarea name="note" rows="3" maxlength="1000"></textarea></label>'
    + choose('assigneeId', 'Assign to', people(s), null, maintenanceSettings.location ? 'The location’s maintenance person' : 'The home’s maintenance person')
    + `<label class="check"><input type="checkbox" name="blocking" value="on" checked> ${h(maintenanceSettings.blockingLabel ?? 'The next guests cannot arrive until this is fixed')}</label>`
    + photoInput('Photos (optional)', 0, 6), 'Add task and email', 'enctype="multipart/form-data" data-photos') : empty(maintenanceSettings.missingLocation ?? 'Add a home first.')
  const exportQuery = category ? '?' + new URLSearchParams({ category }).toString() : ''
  const register = search + clear + `<p><a href="/api/cabin/maintenance.csv${h(exportQuery)}">Download tasks (CSV)</a></p>`
  return heading('Maintenance', maintenanceSettings.title ?? 'Broken things become tasks with photos',
    maintenanceSettings.description ?? 'Cleaners report problems from their turnover; you can add one by hand. Each goes to the home’s maintenance person by email, and an open blocking task shows the home as not ready.')
    + `<div class="columns"><div>${panel('Open tasks', register + (open.map(t => card(s, t)).join('') || empty('No open maintenance tasks.')))}</div><div>${panel('Add a task', add)}</div></div>`
    + (closed.length ? panel('Recently closed', closed.map(t => card(s, t)).join('')) : '')
}
