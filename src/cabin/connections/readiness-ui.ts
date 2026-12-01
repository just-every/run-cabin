import { badge, empty, h, panel } from '../ui/shared'
import type { Property } from '../model'
import type { goLiveReadiness } from './readiness'

type Checklist = Awaited<ReturnType<typeof goLiveReadiness>>
const capabilities = { calendars: 'Calendar sync', payments: 'Direct payments', messaging: 'Guest messages', codes: 'Door codes' } as const

export function readinessChecklist(properties: Property[], checklist: Checklist) {
 const cards = checklist.map(({ propertyId, checks }) => {
  const home = properties.find(p => p.id === propertyId)
  if (!home) return ''
  const rows = (Object.keys(capabilities) as (keyof typeof capabilities)[]).map(key => {
   const { status, detail, blockers } = checks[key]
   return `<li><strong>${capabilities[key]}</strong> ${badge(status)}${detail ? `<p>${h(detail)}</p>` : ''}${blockers.length ? `<ul>${blockers.map(({ status: issue, role, step, href }) => `<li>${issue === status ? '' : badge(issue) + ' '}<strong>${h(role)}</strong> · ${href ? `<a href="${h(href)}">${h(step)}</a>` : h(step)}</li>`).join('')}</ul>` : ''}</li>`
  }).join('')
  return `<article class="record" id="connections-home-${h(propertyId)}"><h3>${h(home.name)}</h3><ul>${rows}</ul></article>`
 }).join('')
 return panel('Connections checklist', '<p>Calendar sync shows the last recorded read. Publish Cabin’s export links separately for channels that need to read Cabin. Configured payments, messages and door codes still need a live payment, a delivered message and a physical door test.</p>' + (cards || empty('Add a home in Properties & people to check its connections.')))
}
