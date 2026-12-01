import { cabinProfile } from '../profile'
import { type Actor, type Property } from '../model'
import { hasAction } from '../permissions/policy'
import { csvCell } from '../statements'

export const propertyExportColumns = ['Property ID', 'Property name', 'Owner name', 'Owner email', 'Commission (%)']
export const propertyReferenceColumn = 'Register reference'

export function canReadPropertyRegister(actor: Actor) {
  return !actor.isAgent
    && (actor.role === 'owner' || actor.role === 'manager')
    && actor.scope?.pmsRole !== 'rental_owner'
    && hasAction(actor, 'owners:read')
}

export function canExportPropertyRegister(actor: Actor) {
  return canReadPropertyRegister(actor) && hasAction(actor, 'finance:read')
}

export const propertyQuery = (params: URLSearchParams) => (params.get('q') ?? '').trim().slice(0, 160)

export function filterProperties(properties: Property[], query: string) {
  if (!query) return properties
  const needle = query.toLowerCase()
  return properties.filter(property => [
    property.name, property.ownerName, property.ownerEmail,
    cabinProfile.propertyReferenceLabel ? property.registerReference : null,
  ].some(value => value?.toLowerCase().includes(needle)))
}

export function propertyRegisterCsv(properties: Property[]) {
  const includeReference = Boolean(cabinProfile.propertyReferenceLabel)
  const rows = [
    [...propertyExportColumns, ...(includeReference ? [propertyReferenceColumn] : [])],
    ...properties.map(p => [p.id, p.name, p.ownerName, p.ownerEmail, p.commissionBps / 100, ...(includeReference ? [p.registerReference] : [])]),
  ]
  // Escape literal leading apostrophes as well as formulas so Move in can
  // reverse the spreadsheet protection without changing the stored values.
  return rows.map(row => row.map(value => csvCell(typeof value === 'string' && value.startsWith("'") ? "'" + value : value)).join(',')).join('\r\n') + '\r\n'
}
