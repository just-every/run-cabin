import { date, key, value } from './csv'
import type { NativeHome, NativeStay, Normalized, Row, Table } from './types'

const field = (name: string, required: boolean, ...aliases: string[]) => ({ name, required, aliases: [name, ...aliases] })
const profiles = {
  reservations: { label: 'Reservations and guest contacts', fields: [
    field('Reservation ID', true, 'Id', 'Booking ID'), field('Listing ID', false, 'House_Id', 'Rental ID'),
    field('Listing name', false, 'HouseName', 'Rental'), field('Arrival', true, 'DateArrival', 'Check-in'),
    field('Departure', true, 'DateDeparture', 'Check-out'), field('Guest name', true, 'Name', 'Guest'),
    field('Guest email', false, 'Email'), field('Guest phone', false, 'Phone'), field('Status', false),
    field('Channel', false, 'Source'), field('Channel detail', false, 'SourceText'),
    field('Reservation type', false, 'Type'), field('Channel reference', false),
  ] },
  listings: { label: 'Listings', fields: [
    field('Listing ID', true, 'House_Id', 'Rental ID'), field('Listing name', true, 'HouseName', 'Rental'),
    field('Owner name', false), field('Owner email', false), field('Commission percent', false),
  ] },
  balances: { label: 'Reconciled opening owner balances', fields: [
    field('Balance ID', true), field('Listing ID', true, 'House_Id', 'Rental ID'), field('Owner email', true),
    field('Opening balance', true), field('Currency', true), field('As of', true),
  ] },
}

export const lodgifyProfiles = Object.entries(profiles).map(([kind, profile]) => ({ kind, ...profile }))
type Kind = keyof typeof profiles
type DateOrder = 'dmy' | 'mdy'

function sourceDate(raw: string, order: DateOrder) {
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw)
  if (parts && order === 'dmy') return date(`${parts[2]}/${parts[1]}/${parts[3]}`)
  return date(raw)
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Choose a report type and map its Lodgify columns')
  return value as Record<string, unknown>
}

export function lodgifyRows(tables: Table[], input: unknown, out: Normalized) {
  if (typeof input === 'string') {
    try { input = JSON.parse(input) } catch { throw new Error('Choose a report type and map its Lodgify columns') }
  }
  if (!Array.isArray(input) || input.length !== tables.length) throw new Error('Map each Lodgify CSV before previewing')
  const byFile = new Map<string, Record<string, unknown>>()
  const fileNames = new Set(tables.map(table => table.name))
  for (const item of input) {
    const mapping = object(item)
    if (typeof mapping.file !== 'string' || !fileNames.has(mapping.file) || byFile.has(mapping.file)) throw new Error('Map each Lodgify CSV once using its uploaded file name')
    byFile.set(mapping.file, mapping)
  }

  const homes: NativeHome[] = [], stays: NativeStay[] = [], cutover: Table[] = []
  const seenListings = new Set<string>()
  for (const table of tables) {
    const mapping = byFile.get(table.name)!
    const kind = mapping.kind as Kind
    if (typeof kind !== 'string' || !Object.hasOwn(profiles, kind)) throw new Error(`Choose a report type for ${table.name}`)
    const { fields, label } = profiles[kind]
    const order = mapping.dateOrder ?? 'dmy'
    if (order !== 'dmy' && order !== 'mdy') throw new Error(`Choose a date order for ${table.name}`)
    const columns = new Map(table.columns.map(column => [key(column), column]))
    const chosen = object(mapping.columns)
    const mapped = new Map<string, string>()
    const used = new Set<string>()
    for (const [name, column] of Object.entries(chosen)) {
      const original = typeof column === 'string' ? columns.get(key(column)) : undefined
      if (!original || used.has(original) || !fields.some(field => field.name === name)) {
        throw new Error(`Map ${name} to a distinct column in ${table.name}`)
      }
      mapped.set(name, original)
      used.add(original)
    }
    const missing = fields.filter(field => field.required && !mapped.has(field.name)).map(field => field.name)
    if (kind === 'reservations' && !mapped.has('Listing ID') && !mapped.has('Listing name')) missing.push('Listing ID or Listing name')
    const terms = ['Owner name', 'Owner email', 'Commission percent']
    if (kind === 'listings' && terms.some(name => mapped.has(name))) missing.push(...terms.filter(name => !mapped.has(name)))
    if (missing.length) throw new Error(`Map these columns in ${table.name}: ${missing.join(', ')}`)
    out.mappings.push({ file: table.name, kind: `Lodgify ${label.toLowerCase()}`, columns: table.columns,
      fields: fields.flatMap(({ name }) => mapped.has(name) ? [{ field: name, column: mapped.get(name)! }] : []),
      unmappedColumns: table.columns.filter(column => !used.has(column)),
      ...(kind !== 'listings' ? { dateOrder: order } : {}) })

    const rows: Row[] = []
    for (const row of table.rows) {
      const get = (name: string) => value(row.values, mapped.get(name) ?? '')
      if (kind === 'reservations') {
        const type = key(get('Reservation type'))
        const source = get('Channel'), detail = get('Channel detail')
        const channel = key(source) === 'manual' && detail ? detail : source || detail
        const status = get('Status')
        stays.push({
          id: get('Reservation ID'), listingId: get('Listing ID'), listingName: get('Listing name'), guestId: '',
          guestName: get('Guest name'), email: get('Guest email'), phone: get('Guest phone'),
          start: sourceDate(get('Arrival'), order), end: sourceDate(get('Departure'), order),
          channel: key(channel) === 'lodgify' ? 'direct' : channel, status: key(status) === 'booked' ? 'confirmed' : status,
          channelRef: get('Channel reference'), location: row.location,
          error: row.error || (type && type !== 'booking' ? 'Only Lodgify booking rows can become reservations' : undefined),
        })
        continue
      }
      if (kind === 'listings') {
        const id = get('Listing ID'), name = get('Listing name')
        const reason = row.error || (!id || id.length > 100 || !name || name.length > 160
          ? 'Listing needs an ID up to 100 characters and a name up to 160 characters'
          : seenListings.has(id) ? 'Duplicate Lodgify listing ID' : '')
        if (reason) {
          out.refusals.push({ ...row.location, kind: 'listing', ...(id ? { externalId: id } : {}), reason })
          continue
        }
        seenListings.add(id)
        homes.push({ id, name, location: row.location })
        if (!terms.some(name => get(name))) continue
      }
      const values = Object.fromEntries([...mapped.keys()].map(name => [key(name), get(name)]))
      values['provider'] = 'lodgify'
      values['record type'] = kind === 'listings' ? 'home' : 'balance'
      if (kind === 'balances') values['as of'] = sourceDate(get('As of'), order)
      rows.push({ ...row, values })
    }
    if (rows.length) cutover.push({ ...table, rows })
  }
  const counts = new Map<string, number>()
  for (const stay of stays) if (stay.id) counts.set(stay.id, (counts.get(stay.id) ?? 0) + 1)
  for (const stay of stays) {
    if ((counts.get(stay.id) ?? 0) > 1 && !stay.error) stay.error = 'Duplicate Lodgify reservation ID. Keep one verified row for this ID and preview again.'
  }
  return { homes, stays, cutover }
}
