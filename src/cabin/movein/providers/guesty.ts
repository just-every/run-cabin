import { ZONES } from '../../clock'
import { emailValid, key, value } from './csv'
import type { Location, Normalized, Row, SourceHome, Table } from './types'

const propertyFields = ['Listing ID', 'Nickname', "Listing's nickname", 'Title', "Listing's title", 'Address', "Listing's address", 'Time zone', 'Timezone', 'Listing status', 'Status', 'Active']
const stayFields = ['Reservation ID', 'Confirmation code', 'Listing ID', "Listing's nickname", "Listing's title", "Guest's name", "Guest's email", "Guest's phone", 'Check-in', 'Check-in date', 'Check-out', 'Check-out date', 'Source', 'Channel', 'Integration', 'Status']
const memberFields = ['First name', 'Last name', 'Name', 'Full name', 'Email', 'Email address', 'Role', 'Roles', 'Status']

const propertyAliases = [['Nickname', "Listing's nickname", 'Title', "Listing's title"], ['Address', "Listing's address"], ['Time zone', 'Timezone'], ['Listing status', 'Status', 'Active']]
const reservationAliases = [["Listing's nickname", "Listing's title"], ['Check-in', 'Check-in date'], ['Check-out', 'Check-out date'], ['Source', 'Channel', 'Integration']]
const memberAliases = [['Name', 'Full name'], ['Email', 'Email address'], ['Role', 'Roles']]

export function reportFields(plan: Normalized, table: Table, row: Row, kind: string, externalId: string) {
  const fields = kind === 'home' ? propertyFields : kind === 'reservation' ? stayFields : memberFields
  const aliases = kind === 'home' ? propertyAliases : kind === 'reservation' ? reservationAliases : memberAliases
  const supported = new Set(fields.map(key))
  const ignored = new Map<string, string>()
  for (const group of aliases) {
    const chosen = group.find(name => Object.hasOwn(row.values, key(name)))
    if (!chosen) continue
    for (const name of group) {
      if (name !== chosen && value(row.values, name) !== value(row.values, chosen)) ignored.set(key(name), chosen)
    }
  }
  for (const column of table.columns) {
    const used = ignored.get(key(column))
    if (value(row.values, column) && (used || !supported.has(key(column)))) {
      plan.omissions?.push({ ...row.location, kind, externalId, field: column, reason: used ?
        `Cabin uses the ${used} column for this field. This additional source value was excluded.` :
        'This Guesty export column has no move-in mapping.' })
    }
  }
}

export function guestyHome(row: Row): { settings?: SourceHome['settings']; error?: string } {
  const r = row.values, status = key(value(r, 'Listing status', 'Status', 'Active'))
  if (row.error) return { error: row.error }
  if (status && !['active', 'listed', 'yes', 'true'].includes(status)) {
    return { error: 'Inactive, archived or unknown listing status cannot be represented by an active Cabin property.' }
  }
  const address = value(r, 'Address', "Listing's address"), timeZone = value(r, 'Time zone', 'Timezone')
  if (address.length > 300) return { error: 'The property address exceeds Cabin’s 300-character limit.' }
  if (timeZone && !ZONES.some(([zone]) => zone === timeZone)) {
    return { error: 'The property time zone is outside Cabin’s supported US time zones.' }
  }
  return address || timeZone ? { settings: { ...(address && { address }), ...(timeZone && { timeZone }) } } : {}
}

const memberEmail = (r: Row['values']) => value(r, 'Email', 'Email address').toLowerCase()
export function isGuestyUsers(table: Table) {
  const cols = new Set(table.columns.map(key))
  return ['email', 'email address'].some(v => cols.has(v)) &&
    ['first name', 'name', 'full name'].some(v => cols.has(v)) &&
    (['role', 'roles'].some(v => cols.has(v)) || /^(?:guesty[-_ ]?)?users?(?:[-_ ].*)?\.(csv|tsv)$/i.test(table.name))
}

// A reviewed mapping cannot resolve contradictory access states in the source.
export function conflictingGuestyUsers(tables: Table[]) {
  const signatures = new Map<string, string>(), conflicts = new Set<string>()
  for (const table of tables.filter(isGuestyUsers)) for (const { values } of table.rows) {
    const email = memberEmail(values)
    const access = JSON.stringify([key(value(values, 'Role', 'Roles')), key(value(values, 'Status'))])
    if (signatures.has(email) && signatures.get(email) !== access) conflicts.add(email)
    signatures.set(email, access)
  }
  return conflicts
}

export function readGuestyUsers(table: Table, plan: Normalized, approved: Map<string, Row>, used: Set<string>, conflicts: Set<string>) {
  for (const row of table.rows) {
    const r = row.values, email = memberEmail(r), name = value(r, 'Name', 'Full name') ||
      [value(r, 'First name'), value(r, 'Last name')].filter(Boolean).join(' ')
    const externalId = `user-row-${row.location.row}`
    const role = key(value(r, 'Role', 'Roles')), state = key(value(r, 'Status')), mapping = approved.get(email)
    const refuse = (reason: string) => plan.refusals.push({ ...row.location, kind: 'member', externalId, reason })
    plan.sourceCounts!.members++
    reportFields(plan, table, row, 'member', externalId)
    if (row.error || !emailValid(email) || email.length > 254 || !name || name.length > 160) {
      refuse(row.error ?? 'Guesty user needs a valid email and a name within Cabin’s limit.'); continue
    }
    if (mapping) used.add(email)
    if (conflicts.has(email)) { refuse('Guesty user rows disagree on access for this email. Resolve the source conflict.'); continue }
    if (!mapping) { refuse('Missing reviewed Cabin access mapping for this Guesty user.'); continue }
    // Require explicit reviewed actions and listing IDs. The Guesty CSV is not
    // evidence of Cabin role equivalence or of a dynamic property scope.
    const pmsRole = value(mapping.values, 'Cabin role')
    const propertyIds = value(mapping.values, 'Assigned listing IDs').split('|').map(v => v.trim()).filter(Boolean)
    const actions = value(mapping.values, 'Cabin actions').split('|').map(v => v.trim()).filter(Boolean)
    const expectedState = key(value(mapping.values, 'Guesty access state'))
    const expectedRole = key(value(mapping.values, 'Guesty role'))
    if ((state && state !== expectedState) || (role && role !== expectedRole)) {
      refuse('Reviewed access mapping disagrees with the Guesty user export.'); continue
    }
    if (!['active', 'inactive', 'suspended'].includes(expectedState) || !expectedRole) {
      refuse('Guesty access is pending, deleted or unknown. No Cabin access was created.'); continue
    }
    plan.members!.push({ externalId, name, email, active: expectedState === 'active', pmsRole, propertyIds, actions, location: row.location })
  }
}

export function guessReportId(row: Row): string | undefined {
  return value(row.values, 'Reservation ID', 'Listing ID', 'Task ID', 'Owner ID', 'ID') || undefined
}

export function guestyRowKind(table: Table): string {
  const cols = new Set(table.columns.map(key))
  if (cols.has('task id')) return 'task'
  if (cols.has('listing id') && ['confirmation code', 'reservation id', 'nickname', "listing's nickname", 'title', "listing's title"].some(c => cols.has(c))) return 'unrecognized'
  if (/task/i.test(table.name)) return 'task'
  if (cols.has('owners portal activation') || cols.has('number of properties') || /owner/i.test(table.name)) return 'owner'
  if (/(?:^|[^a-z])(?:contacts?|guests?)(?:[^a-z]|$)/i.test(table.name)) return 'contact'
  return 'unrecognized'
}

export function countRefusedReport(plan: Normalized, table: Table, kind: string) {
  plan.mappings.push({ file: table.name, kind: `Unsupported Guesty ${kind} report`, columns: table.columns })
  for (const row of table.rows) {
    const location: Location = row.location, externalId = guessReportId(row)
    plan.refusals.push({ ...location, kind: kind === 'owner' ? 'unrecognized' : kind, ...(externalId && { externalId }), reason: row.error ?? 'This Guesty report has no native Cabin move-in mapping.' })
  }
}

export function readGuestyOwners(table: Table, plan: Normalized) {
  for (const row of table.rows) {
    const r = row.values, email = value(r, 'Email').toLowerCase(), name = value(r, 'Name')
    const stateColumns = ['Owners Portal activation', 'Owners Portal status', 'Owner registration status', 'Owners Portal activation or registration status', 'Status']
    const states = stateColumns.map(c => key(value(r, c))).filter(Boolean)
    const status = states[0] ?? ''
    const supported = new Set(['Name', 'Email', 'Number of properties', 'Owner ID', 'ID', ...stateColumns].map(key))
    const externalId = guessReportId(row) ?? `owner-row-${row.location.row}`
    plan.sourceCounts!.owners++
    if (row.error || !emailValid(email) || !name || name.length > 160) {
      plan.refusals.push({ ...row.location, kind: 'owner', externalId, reason: row.error ?? 'Owner row needs a valid email and name.' })
      continue
    }
    for (const field of table.columns) if (!supported.has(key(field)) && value(r, field)) {
      plan.omissions?.push({ ...row.location, kind: 'owner', externalId, field, reason: 'Cabin’s rental ownership records have no mapping for this field.' })
    }
    const properties = value(r, 'Number of properties')
    plan.owners!.push({ externalId, name, email, status: states.every(s => s === status) ? status : 'conflicting', properties, location: row.location })
  }
}
