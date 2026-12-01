import { key } from './csv'
import { lodgifyRows } from './lodgify-native'
import { hospitableRows } from './hospitable'
import type { FieldMapping, NativeHome, NativeStay, Provider, Row, Table, UnmappedColumn } from './types'
import { uplistingRows } from './uplisting'

export function nativeRows(provider: Provider, table: Table): { homes: NativeHome[]; stays: NativeStay[]; kind: string; omittedColumns?: string[]; fields?: FieldMapping[]; unmapped?: UnmappedColumn[]; unmappedColumns?: string[] } {
  if (provider === 'lodgify') return lodgifyRows(table)
  if (provider === 'hospitable') return hospitableRows(table)
  if (provider === 'uplisting') return uplistingRows(table)
  const columns = table.columns.map(key)
  const has = (...names: string[]) => names.every(name => columns.includes(key(name)))
  const omitted = new Set<string>()
  function mapRows<T>(map: (read: (...names: string[]) => string, row: Row) => T): T[] {
    return table.rows.map(row => {
      const used = new Set<string>()
      const record = map((...names) => {
        const column = names.map(key).find(name => Object.hasOwn(row.values, name))
        if (column === undefined) return ''
        used.add(column)
        return row.values[column]
      }, row)
      for (const column of columns) {
        if (row.values[column] && !used.has(column)) omitted.add(column)
      }
      return record
    })
  }
  const omittedColumns = () => table.columns.filter((_, index) => omitted.has(columns[index]))
  if (provider === 'guesty' && has('Listing ID') && !has('Confirmation code')) {
    if (!['Nickname', "Listing's nickname", 'Title', "Listing's title"].some(name => has(name))) throw new Error('Guesty properties report needs Listing ID and Nickname or Title')
    const homes = mapRows((read, { location, error }) => ({
      id: read('Listing ID'), name: read('Nickname', "Listing's nickname", 'Title', "Listing's title"), location, error,
    }))
    return { kind: 'Guesty properties report', stays: [], homes, omittedColumns: omittedColumns() }
  }
  const signature = provider === 'guesty' ? ['Confirmation code', 'Listing ID']
    : provider === 'hostaway' ? ['Reservation ID', 'Listing name', 'Arrival date', 'Departure date']
      : ['Booking #', 'Property', 'Arrival', 'Departure']
  if (!has(...signature)) throw new Error(`Unrecognized ${provider} report. Required columns: ${signature.join(', ')}`)
  const stays = mapRows((read, { location, error }) => {
    if (provider === 'guesty') return {
      id: read('Reservation ID', 'Confirmation code'), listingId: read('Listing ID'), listingName: read("Listing's nickname", "Listing's title"), guestId: '',
      guestName: read("Guest's name"), email: read("Guest's email"), phone: read("Guest's phone"),
      start: read('Check-in', 'Check-in date'), end: read('Check-out', 'Check-out date'), channel: read('Source', 'Channel', 'Integration'), status: read('Status'), channelRef: read('Confirmation code'), location, error,
    }
    if (provider === 'hostaway') return {
      id: read('Reservation ID'), listingId: '', listingName: read('Listing name'), guestId: '', guestName: read('Guest name'), email: '', phone: '',
      start: read('Arrival date'), end: read('Departure date'), channel: read('Channel name'), status: read('Reservation status'), channelRef: '', location, error,
    }
    return {
      id: read('Booking #'), listingId: '', listingName: read('Property'), guestId: '', guestName: read('Guest'), email: read('Email'), phone: read('Phone'),
      start: read('Arrival'), end: read('Departure'), channel: '', status: '', channelRef: '', location, error,
    }
  })
  const kind = provider === 'hostaway' ? 'Hostaway Rental Activity reservations report'
    : provider === 'ownerrez' ? 'OwnerRez Date Range stay report' : 'Guesty reservations report'
  return { homes: [], kind, stays, omittedColumns: omittedColumns() }
}
