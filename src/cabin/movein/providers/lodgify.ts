import { date, key, value } from './csv'
import type { NativeStay, Row, Table } from './types'

const requiredColumns = ['Id', 'Type', 'Source', 'SourceText', 'Name', 'DateArrival', 'DateDeparture', 'HouseName', 'House_Id', 'Status']

function stayDate(input: string): string {
  const dayFirst = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input)
  if (dayFirst) {
    const [, day, month, year] = dayFirst
    return date(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`)
  }
  return date(input)
}

function booking({ values, location, error }: Row): NativeStay {
  const listingId = value(values, 'House_Id')
  const start = stayDate(value(values, 'DateArrival'))
  const end = stayDate(value(values, 'DateDeparture'))
  const type = key(value(values, 'Type'))
  const rawStatus = value(values, 'Status')
  const sourceStatus = key(rawStatus)
  const source = value(values, 'SourceText') || value(values, 'Source')
  const channel = key(source) === 'your websites' ? 'website' : source

  // The report can identify an OTA in SourceText even when Source says Manual.
  const status = sourceStatus === 'booked' ? 'confirmed' : sourceStatus
  if (!error) {
    if (type !== 'booking') error = 'Lodgify Type must be Booking. Inquiries and blocks require separate review.'
    else if (!listingId) error = 'Lodgify House_Id is missing. Export the rental ID to match this booking to a cutover home.'
    else if (!start || !end || end <= start) error = 'Lodgify dates must be valid DD/MM/YYYY or YYYY-MM-DD dates, with departure after arrival.'
    else if (!['booked', 'canceled', 'cancelled'].includes(sourceStatus)) error = `Lodgify status ${rawStatus || '(blank)'} is unsupported. Verify the booking status in Lodgify.`
  }

  return {
    id: value(values, 'Id'), listingId, listingName: value(values, 'HouseName'), guestId: '',
    guestName: value(values, 'Name'), email: value(values, 'Email'), phone: value(values, 'Phone'),
    start, end, channel, status: type === 'booking' ? status : '', channelRef: '', location, error,
  }
}

export function lodgifyRows(table: Table) {
  const columns = new Set(table.columns.map(key))
  const missing = requiredColumns.filter(name => !columns.has(key(name)))
  if (missing.length) throw new Error(`Unrecognized Lodgify Reservations booking report. Missing columns: ${missing.join(', ')}`)
  return { kind: 'Lodgify Reservations booking report', homes: [], stays: table.rows.map(booking) }
}
