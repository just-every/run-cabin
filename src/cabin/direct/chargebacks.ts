import { documentDownload } from '../agreements/ui'
import { accessSecrets } from '../connections/access'
import { sensitiveTextRedactor } from '../connections/redaction'
import { turnoverPhoto } from '../domain'
import { approve, exact, manager, need, newId, query, sha, text, type Actor, type Approval, type Booking, type Context, type StoredPhoto } from '../model'
import { hasAction, requireProperty } from '../permissions/policy'
import { assertLive, mutate } from '../storage'
import { signedAgreement } from './public-ui'
import type { DirectStay } from './types'

interface Packet {
  reservation: { id: string; property: string; channel: string; reference: string | null; start: string; end: string }
  agreements: { id: string; document: string }[]
  messages: { id: string; direction: 'in' | 'out'; channel: string; at: string; subject: string; text: string }[]
  turnovers: { id: string; at: string; checks: string[]; caption: string; photos: StoredPhoto[] }[]
}
export interface ChargebackCase {
  id: string
  revision: string
  bookingId: string
  propertyId: string
  reference: string
  reason: string
  dueAt: string
  status: 'draft' | 'approved'
  packet: Packet
  approval?: Approval
}

export function canReadChargebacks(actor: Actor) {
  return !actor.isAgent && ['owner', 'manager'].includes(actor.role)
    && ['finance:read', 'identity:read', 'inbox:read', 'operations:read'].every(action => hasAction(actor, action))
}

export function disputeStay(booking: Booking | undefined): booking is Booking {
  // Restoring a stay pauses service. Local evidence review and download remain available.
  return !!booking && (booking.kind ?? 'stay') === 'stay' && !booking.guestErasedAt
}

async function cases(db: D1Database, field: 'id' | 'bookingId', id: string) {
  const filter = field === 'id' ? 'id=?' : "json_extract(data,'$.bookingId')=?"
  const rows = await db.prepare(`SELECT data FROM cb_records WHERE kind='chargebackCases' AND ${filter} ORDER BY rowid`)
    .bind(id).all<{ data: string }>()
  return rows.results.map(row => JSON.parse(row.data) as ChargebackCase)
}

export async function chargebackCases(db: D1Database, actor: Actor, booking: Booking | undefined) {
  if (!canReadChargebacks(actor) || !disputeStay(booking)) return []
  requireProperty(actor, booking.propertyId)
  const rows = (await cases(db, 'bookingId', booking.id)).filter(row => row.propertyId === booking.propertyId)
  await assertLive(db, actor)
  return rows
}

function deadline(value: unknown) {
  const raw = text(value, 'response deadline in UTC', 24)
  need(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z?$/.test(raw), 'Enter a valid response deadline in UTC')
  const [seconds, milliseconds = ''] = raw.replace(/Z$/, '').split('.')
  const expected = (seconds.length === 16 ? seconds + ':00' : seconds) + '.' + milliseconds.padEnd(3, '0') + 'Z'
  const date = new Date(expected)
  need(Number.isFinite(date.getTime()) && date.toISOString() === expected, 'Enter a valid response deadline in UTC')
  return expected
}

async function evidence(c: Context, b: Booking, redact: (value: string) => string): Promise<Packet> {
  const agreement = c.data.rentalAgreements.find(a => a.bookingId === b.id && a.propertyId === b.propertyId)
  const agreements: Packet['agreements'] = []
  if (agreement) for (const d of agreement.documents) {
    if (d.signature) {
      const safeDocument = { ...d, signature: { ...d.signature, userAgent: undefined } }
      agreements.push({ id: d.id, document: redact(await documentDownload(agreement, safeDocument).text()) })
    }
  }
  if (!agreements.length && b.channel === 'direct') {
    const saved = await c.db.prepare("SELECT data FROM cb_direct_stays WHERE property_id=? AND json_extract(data,'$.bookingId')=?")
      .bind(b.propertyId, b.id).first<string>('data')
    const direct: DirectStay | undefined = saved ? JSON.parse(saved) : undefined
    if (direct?.signature) agreements.push({ id: direct.signature.version, document: redact(await signedAgreement(direct).text()) })
  }
  const messages = c.data.messages
    .filter(m => m.bookingId === b.id && m.propertyId === b.propertyId && ['received', 'sent'].includes(m.status))
    .map(m => ({ id: m.id, direction: m.direction, channel: m.channel, at: m.sentAt ?? m.createdAt, subject: redact(m.subject), text: redact(m.text) }))
  const turnovers = c.data.turnovers
    .filter(t => t.bookingId === b.id && t.propertyId === b.propertyId && t.status === 'completed')
    .flatMap(t => {
      const d = t.completion
      if (!d) return []
      return [{ id: t.id, at: d.completedAt, checks: d.checks.map(redact), caption: redact(d.caption),
        photos: d.photos ?? [{ id: d.photoId, mimeType: d.mimeType, sha256: d.sha256 }] }]
    })
  need(turnovers.reduce((total, t) => total + t.photos.length, 0) <= 40, 'This reservation has too many turnover photos for one packet', 413)
  return {
    reservation: { id: b.id, property: redact(c.data.properties.find(p => p.id === b.propertyId)!.name), channel: b.channel,
      reference: b.channelRef ? redact(b.channelRef) : null, start: b.start, end: b.end },
    agreements, messages, turnovers
  }
}

function caseSummary(row: ChargebackCase) {
  const { packet: _packet, ...summary } = row
  return summary
}

export function chargebackCommand(db: D1Database, actor: Actor, name: string, input: Record<string, unknown>) {
  manager(actor)
  need(canReadChargebacks(actor) && hasAction(actor, name), 'Chargeback casework requires access to reservation evidence', 403)
  return mutate(db, actor, name, async c => {
    const opening = name === 'direct.chargeback.open'
    const existing = opening ? undefined : (await cases(db, 'id', text(input.id, 'case ID')))[0]
    need(opening || existing, 'Chargeback case not found', 404)
    const booking = c.data.bookings.find(b => b.id === (existing?.bookingId ?? input.bookingId))
    need(disputeStay(booking) && (!existing || booking.propertyId === existing.propertyId), 'Reservation unavailable for chargeback casework', 404)
    requireProperty(actor, booking.propertyId)
    if (existing) exact(existing, input.revision)
    let row: ChargebackCase
    if (name === 'direct.chargeback.approve') {
      row = existing!
      need(input.confirm === 'yes', 'Confirm you reviewed this evidence and response deadline')
      approve(c, 'chargebackCases', row, input.revision)
      for (const turnover of row.packet.turnovers) {
        for (const photo of turnover.photos) await verifiedPhoto(db, actor, row, turnover.id, photo)
      }
    } else {
      need(opening || name === 'direct.chargeback.revise', 'Unknown chargeback command', 404)
      const redact = sensitiveTextRedactor(accessSecrets(c.data))
      const reference = existing?.reference ?? redact(text(input.reference, 'dispute reference', 200))
      const reason = redact(text(input.reason, 'dispute reason', 2000))
      const dueAt = deadline(input.dueAt)
      if (opening) {
        const duplicate = (await cases(db, 'bookingId', booking.id)).find(r => r.propertyId === booking.propertyId && r.reference === reference)
        if (duplicate) return caseSummary(duplicate)
      }
      const packet = await evidence(c, booking, redact)
      if (existing && existing.reason === reason && existing.dueAt === dueAt && JSON.stringify(existing.packet) === JSON.stringify(packet)) return caseSummary(existing)
      row = { id: existing?.id ?? newId(), revision: newId(), bookingId: booking.id, propertyId: booking.propertyId,
        reference, reason, dueAt, status: 'draft', packet }
    }
    const payload = JSON.stringify(row)
    need(new TextEncoder().encode(payload).byteLength <= 750_000, 'The reservation evidence is too large for one packet', 413)
    c.queries.push(query("INSERT INTO cb_records(kind,id,revision,data) VALUES('chargebackCases',?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,data=excluded.data", row.id, row.revision, payload))
    c.entityId = row.id
    c.audit = [{ kind: 'chargebackCases', id: row.id, propertyId: row.propertyId, bookingId: row.bookingId, revision: row.revision, result: row.status }]
    return caseSummary(row)
  })
}

const privateHeaders = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }
export const chargebackPath = /^\/api\/cabin\/direct\/chargebacks\/([\w-]+)\/([\w-]+)\/(packet\.json|photos\/([\w-]+))$/

async function verifiedPhoto(db: D1Database, actor: Actor, row: ChargebackCase, turnoverId: string, photo: StoredPhoto) {
  const saved = await turnoverPhoto(db, actor, photo.id, true, { id: turnoverId, bookingId: row.bookingId, propertyId: row.propertyId })
  const bytes = new Uint8Array(saved.bytes)
  need(saved.mimeType === photo.mimeType && await sha(bytes) === photo.sha256, 'Turnover photo evidence changed. Refresh the packet for a new review.', 409)
  return bytes
}

export async function chargebackDownload(db: D1Database, actor: Actor, id: string, revision: string, photoId?: string) {
  need(canReadChargebacks(actor), 'Chargeback evidence access required', 403)
  await assertLive(db, actor)
  const [row] = await cases(db, 'id', id)
  need(row, 'Chargeback case not found', 404)
  requireProperty(actor, row.propertyId)
  const saved = await db.prepare("SELECT data FROM cb_records WHERE kind='bookings' AND id=?")
    .bind(row.bookingId).first<string>('data')
  const booking: Booking | undefined = saved ? JSON.parse(saved) : undefined
  need(disputeStay(booking) && booking.propertyId === row.propertyId, 'Chargeback case not found', 404)
  exact(row, revision)
  const confirmCurrent = async () => {
    const current = await db.prepare("SELECT revision FROM cb_records WHERE kind='chargebackCases' AND id=?").bind(id).first<string>('revision')
    exact({ revision }, current)
    await assertLive(db, actor)
  }
  if (photoId) {
    const turnover = row.packet.turnovers.find(t => t.photos.some(p => p.id === photoId))
    const photo = turnover?.photos.find(p => p.id === photoId)
    need(turnover && photo, 'Photo not found in this revision', 404)
    const bytes = await verifiedPhoto(db, actor, row, turnover.id, photo)
    await confirmCurrent()
    return new Response(bytes, { headers: { ...privateHeaders, 'content-type': photo.mimeType, 'content-security-policy': "default-src 'none'; sandbox" } })
  }
  need(row.status === 'approved' && row.approval?.revision === revision, 'Approve this exact draft before downloading', 409)
  const turnovers = []
  for (const turnover of row.packet.turnovers) {
    const photos = []
    for (const photo of turnover.photos) {
      const bytes = await verifiedPhoto(db, actor, row, turnover.id, photo)
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      photos.push({ ...photo, base64: btoa(binary) })
    }
    turnovers.push({ ...turnover, photos })
  }
  await confirmCurrent()
  return new Response(JSON.stringify({ ...caseSummary(row), packet: { ...row.packet, turnovers } }, null, 2) + '\n', {
    headers: { ...privateHeaders, 'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="cabin-chargeback-${id}-${revision}.json"` }
  })
}
