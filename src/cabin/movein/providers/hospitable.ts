import { channel, date, key, value } from './csv'
import type { NativeStay, Table } from './types'

const required = ['uuid', 'property_id', 'property_name', 'checkin_date', 'checkout_date', 'platform', 'status', 'guest_first_name', 'guest_last_name']

function stayDate(input: string): string {
  if (!/^\d{1,7}$/.test(input)) return date(input)
  const serial = Number(input)
  // Excel's 1900 date system includes a fictitious February 29 at serial 60.
  if (serial < 1 || serial === 60 || serial > 2958465) return ''
  const epoch = Date.UTC(1899, 11, serial < 60 ? 31 : 30)
  return new Date(epoch + serial * 86_400_000).toISOString().slice(0, 10)
}

export function hospitableRows(table: Table) {
  const columns = new Set(table.columns.map(key))
  const missing = required.filter(column => !columns.has(column))
  if (missing.length) throw new Error(`Choose the Hospitable Full Reservation Details CSV. Missing columns: ${missing.join(', ')}`)

  const stays: NativeStay[] = table.rows.map(({ values: row, location, error }) => {
    const id = value(row, 'uuid'), propertyId = value(row, 'property_id'), guestId = value(row, 'guest_uuid')
    const start = stayDate(value(row, 'checkin_date')), end = stayDate(value(row, 'checkout_date'))
    const source = key(value(row, 'platform'))
    const platform = source === 'booking' ? 'booking.com' : channel(source) || ''
    const nativeStatus = key(value(row, 'status'))
    const status = nativeStatus === 'accepted' ? 'confirmed' : ['cancelled', 'canceled'].includes(nativeStatus) ? 'cancelled' : ''
    if (!error) {
      if (!id || !propertyId || [id, propertyId, guestId].some(identity => identity.length > 100)) error = 'Hospitable uuid and property_id are required. Reservation, property and guest IDs may contain at most 100 characters.'
      else if (!start || !end || end <= start) error = 'Invalid Hospitable checkin_date or checkout_date. Use Excel date serials or calendar dates, with checkout after check-in.'
      else if (!status) error = 'Unsupported Hospitable status. Export accepted or cancelled reservations.'
      else if (!platform) error = 'Unsupported Hospitable platform. Use Airbnb, Vrbo, Booking.com, direct or manual reservations.'
    }
    return {
      id, listingId: error ? '' : propertyId, listingName: error ? '' : value(row, 'property_name'), guestId,
      guestName: [value(row, 'guest_first_name'), value(row, 'guest_last_name')].filter(Boolean).join(' '),
      email: value(row, 'guest_email'), phone: value(row, 'guest_phone'),
      start, end, channel: platform, status, channelRef: value(row, 'code'), location, error,
    }
  })
  return { kind: 'Hospitable Full Reservation Details', homes: [], stays }
}
