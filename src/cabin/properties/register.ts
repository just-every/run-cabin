import { cabinProfile } from '../profile'
import { type Actor, type Property } from '../model'
import { hasAction } from '../permissions/policy'
import { csvCell } from '../statements'

export function canReadPropertyRegister(actor: Actor) {
  return !actor.isAgent
    && (actor.role === 'owner' || actor.role === 'manager')
    && actor.scope?.pmsRole !== 'rental_owner'
    && hasAction(actor, 'owners:read')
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
  const label = cabinProfile.propertyReferenceLabel
  const rows = [
    ['Property ID', 'Property name', 'Owner name', 'Owner email', 'Commission (%)', ...(label ? [label] : [])],
    ...properties.map(p => [p.id, p.name, p.ownerName, p.ownerEmail, p.commissionBps / 100, ...(label ? [p.registerReference] : [])]),
  ]
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
