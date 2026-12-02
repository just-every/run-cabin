import { channel, date, emailValid, key, nights, parseCsv, status, value } from './csv'
import { isCutover, readCutover } from './cutover'
import { conflictingGuestyUsers, countRefusedReport, guestyRowKind, isGuestyUsers, readGuestyOwners, readGuestyUsers, reportFields } from './guesty'
import { nativeRows } from './native'
import type { NativeHome, NativeStay, Normalized, Provider, Table, Upload } from './types'
export type { Location, Normalized, Provider, Refusal, SourceBalance, SourceGuest, SourceHome, SourceStay, Upload } from './types'

export const listingId = (provider:string,id:string) => `migrate:${provider}:${id}`

export function normalizeProvider(provider: unknown, files: unknown, asOf: unknown): Normalized {
  if (provider !== 'guesty' && provider !== 'hostaway' && provider !== 'ownerrez') throw new Error('Choose Guesty, Hostaway or OwnerRez')
  if (typeof asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !date(asOf)) throw new Error('Cutover date must be a valid YYYY-MM-DD date')
  if (!Array.isArray(files) || !files.length || files.length > 20) throw new Error('Upload 1 to 20 CSV files')
  const uploads: Upload[] = files.map(file => {
    if (!file || typeof file !== 'object' || typeof file.name !== 'string' || typeof file.text !== 'string' || !file.name || file.name.length > 200) throw new Error('Each file needs a name and text')
    return { name: file.name, text: file.text }
  })
  if (new Set(uploads.map(file => file.name)).size !== uploads.length) throw new Error('File names must be unique')
  if (uploads.reduce((sum, file) => sum + new TextEncoder().encode(file.text).length, 0) > 2 * 1024 * 1024) throw new Error('Move-in uploads must total at most 2 MB')
  const out: Normalized = { provider, homes: [], guests: [], stays: [], balances: [], refusals: [], warnings: ['This profile imports listing identities, reservation dates and guest contacts, owner terms, opening USD balances and retained iCal links only. Prices, payments, threads, attachments, rules, tasks and historical statements need separate exports or later adapters.'], mappings: [], sourceTotals: { reservations: 0, futureNights: 0, ownerBalanceCents: 0 }, asOf }
  if (provider === 'guesty') {
    out.members = []; out.owners = []; out.omissions = []
    out.sourceCounts = { owners: 0, homes: 0, reservations: 0, guestContacts: 0, members: 0, balances: 0, links: 0 }
  }
  uploads.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
  const tables: Table[] = []
  for (const file of uploads) {
    try {
      if (!/\.(csv|tsv)$/i.test(file.name)) throw new Error('Upload CSV/TSV exports; API JSON is supported only by the offline recorded-fixture adapter')
      tables.push(parseCsv(file))
    } catch (error) { out.refusals.push({ file: file.name, row: 1, kind: 'file', reason: error instanceof Error ? error.message : 'Unreadable CSV' }) }
  }
  if (tables.reduce((sum, table) => sum + table.rows.length, 0) > 500) throw new Error('Initial move-in supports at most 500 source rows across all files')
  const supplemental = readCutover(provider, tables.filter(table => isCutover(table.name)), out)
  const nativeHomes: NativeHome[] = [], nativeStays: NativeStay[] = []
  const conflictingUsers = provider === 'guesty' ? conflictingGuestyUsers(tables.filter(t => !isCutover(t.name))) : new Set<string>()
  const usedMappings = new Set<string>()
  for (const table of tables.filter(table => !isCutover(table.name))) {
    if (provider === 'guesty' && isGuestyUsers(table)) {
      out.mappings.push({ file: table.name, kind: 'Guesty user report', columns: table.columns })
      readGuestyUsers(table, out, supplemental.members, usedMappings, conflictingUsers)
      continue
    }
    const kind = provider === 'guesty' ? guestyRowKind(table) : 'unrecognized'
    if (kind === 'owner' && table.columns.some(column => key(column) === 'name') && table.columns.some(column => key(column) === 'email')) {
      out.mappings.push({ file: table.name, kind: 'Guesty owners report', columns: table.columns })
      readGuestyOwners(table, out)
      continue
    }
    if (kind !== 'unrecognized') { countRefusedReport(out, table, kind); continue }
    try {
      const native = nativeRows(provider, table)
      nativeHomes.push(...native.homes); nativeStays.push(...native.stays)
      out.mappings.push({ file: table.name, kind: native.kind, columns: table.columns })
      if (out.sourceCounts) {
        const records = native.homes.length ? native.homes : native.stays
        records.forEach((record, i) => reportFields(out, table, table.rows[i], native.homes.length ? 'home' : 'reservation', record.id))
      }
    } catch (error) {
      if (provider === 'guesty' && table.rows.length) countRefusedReport(out, table, guestyRowKind(table))
      else out.refusals.push({ file: table.name, row: 1, kind: 'file', reason: error instanceof Error ? error.message : 'Unrecognized report' })
    }
  }
  for (const [email, row] of supplemental.members) if (!usedMappings.has(email)) out.refusals.push({ ...row.location, kind: 'access mapping', reason: 'No matching user row in the Guesty export.' })
  if (supplemental.homes.size > 100) throw new Error('Initial move-in supports at most 100 homes')
  const named = new Map<string, string[]>()
  for (const home of supplemental.homes.values()) named.set(home.name, [...(named.get(home.name) || []), home.externalId])
  const sourceHomes = new Map<string, NativeHome>()
  const refuse = (item: NativeStay | NativeHome, kind: string, reason: string) => out.refusals.push({ ...item.location, kind, reason, ...(item.id ? { externalId: item.id } : {}) })
  const seenNativeHomes = new Set<string>(), blockedHomes = new Set<string>()
  for (const home of nativeHomes) {
    if (out.sourceCounts) {
      out.sourceCounts.homes++
      if (seenNativeHomes.has(home.id)) { refuse(home, 'home', 'Duplicate native listing ID. The first source row is authoritative.'); continue }
      seenNativeHomes.add(home.id)
      if (home.error) { blockedHomes.add(home.id); refuse(home, 'home', home.error); continue }
    }
    if (!home.id || home.id.length > 100 || !home.name || home.name.length > 160) { blockedHomes.add(home.id); refuse(home, 'home', 'Native listing needs its ID (at most 100 characters) and name (at most 160 characters)'); continue }
    sourceHomes.set(home.id, home)
  }
  for (const stay of nativeStays) {
    if (!stay.listingId) {
      const matches = named.get(stay.listingName) || []
      if (matches.length === 1) stay.listingId = matches[0]
    }
    if (stay.listingId && !sourceHomes.has(stay.listingId) && !blockedHomes.has(stay.listingId)) {
      if (out.sourceCounts) out.sourceCounts.homes++
      sourceHomes.set(stay.listingId, { id: stay.listingId, name: stay.listingName, location: stay.location })
    }
  }
  // Vacant properties can be supplied explicitly in the cutover inventory.
  for (const home of supplemental.homes.values()) {
    const native = sourceHomes.get(home.externalId)
    if (blockedHomes.has(home.externalId)) {
      for (const link of home.links) out.refusals.push({ ...(link.location ?? home.location!), kind: 'link', externalId: home.externalId, reason: 'Link belongs to a refused listing.' })
      continue
    }
    if (!native && out.sourceCounts) out.sourceCounts.homes++
    out.homes.push({ ...home, ...(native?.name ? { name: native.name, location: native.location, ...(native.settings && { settings: native.settings }) } : {}) })
  }
  for (const home of sourceHomes.values()) if (!supplemental.homes.has(home.id)) refuse(home, 'home', 'Missing owner terms: supply a home row in cabin-cutover CSV')
  if (out.homes.length > 100 || sourceHomes.size > 100) throw new Error('Initial move-in supports at most 100 homes')
  out.balances = supplemental.balances
  const usedSupplements = new Set<string>()
  for (const stay of nativeStays) {
    out.sourceTotals.reservations++
    const hasContact = !!(stay.guestName || stay.email || stay.phone)
    if (out.sourceCounts) { out.sourceCounts.reservations++; if (hasContact) out.sourceCounts.guestContacts++ }
    const refuseStay = (reason: string) => {
      refuse(stay, 'reservation', reason)
      if (out.sourceCounts && hasContact) refuse(stay, 'guest', 'Guest contact belongs to a refused reservation.')
    }
    const extra = supplemental.reservations.get(stay.id)
    if (extra) usedSupplements.add(stay.id)
    const r = extra?.values || {}
    const sourceStatus = stay.status || value(r, 'Status'), sourceChannel = stay.channel || value(r, 'Channel')
    const normalizedStatus = status(sourceStatus), normalizedChannel = channel(sourceChannel)
    const start = date(stay.start), end = date(stay.end)
    if (normalizedStatus === 'confirmed' && start && end && end > start) out.sourceTotals.futureNights += nights(start, end, asOf)
    if (stay.error) { refuseStay(stay.error); continue }
    if (!stay.id || stay.id.length > 100 || stay.listingId.length > 100) { refuseStay('Reservation and listing IDs must be nonempty and at most 100 characters'); continue }
    if (!start || !end || end <= start) { refuseStay('Stay dates must be valid YYYY-MM-DD or US MM/DD/YYYY dates, with departure after arrival'); continue }
    if (!normalizedStatus) { refuseStay('Missing or unsupported reservation status; pending holds, owner stays, and blocks need separate handling'); continue }
    if (!normalizedChannel) { refuseStay('Missing or unsupported channel; provide an explicit supported Channel in a cutover reservation row when absent from the report'); continue }
    if (extra && ((value(r, 'Status') && status(value(r, 'Status')) !== normalizedStatus) || (value(r, 'Channel') && channel(value(r, 'Channel')) !== normalizedChannel))) {
      refuseStay('Supplemental channel/status conflicts with native reservation'); continue
    }
    if (!stay.listingId) { refuseStay('Listing name must match exactly one cutover home or export its native Listing ID'); continue }
    if (!stay.guestName || stay.guestName.length > 160 || stay.guestName === 'Blocked-Off Time') { refuseStay('Guest name is missing, longer than 160 characters, or this row is blocked-off time'); continue }
    if (stay.email.length > 254 || (stay.email && !emailValid(stay.email)) || stay.phone.length > 80) { refuseStay('Guest email is invalid/too long or phone exceeds 80 characters'); continue }
    // Report exports do not guarantee native guest IDs. Preserve one contact per
    // source reservation instead of claiming that matching names identify a person.
    const guestId = stay.guestId || `reservation:${stay.id}:guest`
    out.guests.push({ externalId: guestId, name: stay.guestName, email: stay.email, phone: stay.phone, location: stay.location })
    const channelRef = stay.channelRef || value(r, 'Channel reference'), icalUid = value(r, 'iCal UID')
    out.stays.push({ externalId: stay.id, listingId: stay.listingId, guestId, start, end, channel: normalizedChannel, status: normalizedStatus,
      ...(channelRef ? { channelRef } : {}), ...(icalUid ? { icalUid } : {}), location: stay.location })
  }
  for (const [id, row] of supplemental.reservations) if (!usedSupplements.has(id)) out.refusals.push({ ...row.location, kind: 'reservation mapping', externalId: id, reason: 'Supplemental Reservation ID has no matching native report row' })
  if (!nativeStays.length) out.warnings.push('No native reservation rows were found. Export the full future date range, including cancellations, and check the source reservation count.')
  if (provider === 'guesty' && out.balances.length) out.warnings.push('Opening balances are saved as cutover evidence only. The owner trust ledger and owner statements currently omit these amounts.')
  if (!out.balances.length) out.warnings.push('No opening owner balances were supplied. Add explicit USD balance rows, including zero balances, reconciled to owner statements at cutover.')
  if (out.homes.some(home => !home.links.length)) out.warnings.push('Some homes have no retained channel iCal links. Provide each existing channel export URL in the Cabin cutover file.')
  if (provider === 'hostaway') out.warnings.push('Rental Activity does not include guest email/phone or native listing IDs. Homes match exact listing names; guest contact details remain empty where absent.')
  if (provider === 'ownerrez') out.warnings.push('Date Range Stay report lacks channel/status. Each reservation needs verified Channel and Status in the Cabin cutover file; blocks and pending holds are not imported as confirmed stays.')
  if (provider === 'guesty') out.warnings.push('Guesty reservations reports exclude owner stays. Export properties separately to include vacant homes; owner stays require separate handling.')
  return out
}
