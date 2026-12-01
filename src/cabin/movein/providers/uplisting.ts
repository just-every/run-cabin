import { key, value } from './csv'
import type { NativeStay, Table } from './types'

export const uplistingReport = 'Uplisting Bookings Report'

const requiredColumns = [
  'Property ID', 'Property name', 'Multi-unit name', 'Booking ID', 'Check in', 'Check out',
  'Channel name', 'Guest name', 'Status',
]

function uplistingChannel(source: string) {
  const name = key(source)
  if (name === 'uplisting') return 'direct'
  if (name === 'vrbo (homeaway)') return 'vrbo'
  return source
}

export function uplistingStays(table: Table): NativeStay[] {
  const columns = new Set(table.columns.map(key))
  const missing = requiredColumns.filter(name => !columns.has(key(name)))
  if (missing.length) throw new Error(`${uplistingReport} is missing columns: ${missing.join(', ')}`)

  return table.rows.map(({ values: row, location, error }) => {
    const listingId = value(row, 'Property ID')
    const status = key(value(row, 'Status'))
    const source = value(row, 'Channel name')
    if (!error && !listingId) error = 'Uplisting Property ID is required'
    if (!error && value(row, 'Multi-unit name')) error = 'Uplisting multi-unit bookings need separate review and unit mapping'
    if (!error && status !== 'confirmed' && status !== 'cancelled') error = 'Uplisting Status must be confirmed or cancelled'
    if (!error && !source) error = 'Uplisting Channel name is required'

    return {
      id: value(row, 'Booking ID'),
      listingId,
      listingName: error ? '' : value(row, 'Property name'),
      guestId: '',
      guestName: value(row, 'Guest name'),
      email: value(row, 'Guest email'),
      phone: value(row, 'Guest phone'),
      start: value(row, 'Check in'),
      end: value(row, 'Check out'),
      channel: uplistingChannel(source),
      status,
      channelRef: value(row, 'Confirmation code'),
      location,
      error,
    }
  })
}
