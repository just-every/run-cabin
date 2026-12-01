import { date, key, value } from './csv'
import type { NativeStay, Row, Table } from './types'

const requiredColumns = ['Id', 'Type', 'Source', 'SourceText', 'Name', 'DateArrival', 'DateDeparture', 'HouseName', 'House_Id', 'Status']

const fieldMapping = new Map([
  ['Id', 'Source reservation ID'],
  ['Type', 'Used to select booking rows'],
  ['Source', 'Booking channel when SourceText is blank'],
  ['SourceText', 'Booking channel when present'],
  ['Name', 'Guest name'],
  ['DateArrival', 'Arrival date'],
  ['DateDeparture', 'Checkout date'],
  ['Nights', 'Cabin calculates nights from arrival and checkout'],
  ['HouseName', 'Home name from the first usable booking for this rental ID'],
  ['House_Id', 'Matches the rental to its cutover home'],
  ['DateCreated', 'Excluded · booking creation date'],
  ['TotalAmount', 'Excluded · booking price'],
  ['AmountToPay', 'Excluded · outstanding guest balance'],
  ['Currency', 'Excluded · booking currency. Cutover owner balances must be in USD.'],
  ['PromotionCode', 'Excluded · booking promotion'],
  ['Status', 'Booking status. Declined needs a verified cancellation in the cutover file.'],
  ['Email', 'Guest email'],
  ['Phone', 'Guest phone'],
  ['CountryName', 'Excluded · guest country'],
  ['IPCreated', 'Excluded · source IP address'],
  ['IPCountry', 'Excluded · source IP country'],
].map(([name, destination]) => [key(name), destination]))

export const lodgifyWarnings = [
  'Check the field mapping for excluded booking prices, currencies and outstanding guest balances. Reconcile those amounts in Lodgify and keep its booking and payment reports for reference.',
  'Keep separate source records for listing content, media, rates, guest messages, agreements, refunds, tasks and website or domain redirects. This booking report cannot carry those records or the original guest booking links.',
  'Cabin pauses automatic messages for imported stays. After stopping Lodgify automations, set up lifecycle messages for each home in Inbox to enable reminders for active and future stays.',
]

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
    else if (!['booked', 'canceled', 'cancelled', 'declined'].includes(sourceStatus)) error = `Lodgify status ${rawStatus || '(blank)'} is unsupported. Verify the booking status in Lodgify.`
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
  const fields = table.columns.map(column => ({ column, destination: fieldMapping.get(key(column)) ?? 'Excluded · unsupported column' }))
  return { kind: 'Lodgify Reservations booking report', homes: [], stays: table.rows.map(booking), fields }
}
