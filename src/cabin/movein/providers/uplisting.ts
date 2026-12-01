import { key, value } from './csv'
import type { NativeStay, Table } from './types'

const uplistingReport = 'Uplisting Bookings Report'

const requiredColumns = [
  'Property ID', 'Property name', 'Multi-unit name', 'Booking ID', 'Check in', 'Check out',
  'Channel name', 'Guest name', 'Status',
]
const usedColumns = new Set([
  ...requiredColumns, 'Guest email', 'Guest phone', 'Confirmation code', 'Arrival time', 'Departure time',
].map(key))

function localTime(source: string) {
  const time = /^(\d|[01]\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(source)
  return time ? `${time[1].padStart(2, '0')}:${time[2]}` : undefined
}

function uplistingChannel(source: string) {
  const name = key(source)
  if (name === 'uplisting') return 'direct'
  if (name === 'vrbo (homeaway)') return 'vrbo'
  return source
}

export function uplistingRows(table: Table) {
  const columns = new Set(table.columns.map(key))
  const missing = requiredColumns.filter(name => !columns.has(key(name)))
  if (missing.length) throw new Error(`${uplistingReport} is missing columns: ${missing.join(', ')}`)

  const stays = table.rows.map(({ values: row, location, error }): NativeStay => {
    const listingId = value(row, 'Property ID')
    const listingName = value(row, 'Property name')
    const status = key(value(row, 'Status'))
    const source = value(row, 'Channel name')
    const arrival = value(row, 'Arrival time'), departure = value(row, 'Departure time')
    const arrivalTime = localTime(arrival), departureTime = localTime(departure)
    if (!error && (!listingId || listingId.length > 100)) error = 'Uplisting Property ID is required and must be at most 100 characters'
    if (!error && listingName.length > 160) error = 'Uplisting Property name must be at most 160 characters'
    if (!error && value(row, 'Multi-unit name')) error = 'Uplisting multi-unit bookings need separate review and unit mapping'
    if (!error && status !== 'confirmed' && status !== 'cancelled') error = 'Uplisting Status must be confirmed or cancelled'
    if (!error && !source) error = 'Uplisting Channel name is required'
    if (!error && ((arrival && !arrivalTime) || (departure && !departureTime))) {
      error = 'Uplisting arrival and departure times must be local times in H:MM or HH:MM, with optional zero seconds'
    }

    return {
      id: value(row, 'Booking ID'),
      listingId,
      listingName,
      guestId: '',
      guestName: value(row, 'Guest name'),
      email: value(row, 'Guest email'),
      phone: value(row, 'Guest phone'),
      start: value(row, 'Check in'),
      end: value(row, 'Check out'),
      arrivalTime,
      departureTime,
      channel: uplistingChannel(source),
      status,
      channelRef: value(row, 'Confirmation code'),
      location,
      error,
    }
  })
  return { homes: [], stays, kind: uplistingReport, unmappedColumns: table.columns.filter(column => !usedColumns.has(key(column))) }
}
