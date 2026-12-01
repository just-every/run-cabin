import { type Actor, type Approval, type Context, type StoredPhoto, approve, exact, manager, need, newId, property, query, sha } from '../model'
import { permitsProperty, requireAction, requireProperty } from '../permissions/policy'
import { assertLive, mutate } from '../storage'
import type { PropertyProfile } from '../properties/profile'
import type { ListingPage as WebsiteListing } from '../website/store'

export const listingChannels = ['airbnb', 'vrbo', 'booking.com'] as const
type ListingChannel = typeof listingChannels[number]
type Overrides = Partial<Record<ListingChannel, string>>
const kind = 'listingReviews'
const recordId = (propertyId: string) => `listing-review:${propertyId}`

interface ListingContent {
 name: string
 description: string
 photos: StoredPhoto[]
 amenities: string[]
 occupancy: number
 houseRules: string
 listingIds: PropertyProfile['listingIds']
 overrides: Overrides
}
interface Preview {
 id: string
 revision: string
 baseline: string
 status: 'draft' | 'approved'
 content: ListingContent
 approval?: Approval
}
interface ListingReview {
 id: string
 propertyId: string
 revision: string
 overrides: Overrides
 overridesRevision?: string
 preview?: Preview
}
export interface ListingPage {
 homes: { id: string; name: string }[]
 home?: { id: string; name: string }
 revision: string
 overrides: Overrides
 preview?: Preview
 stale: boolean
 ready: boolean
}

function human(actor: Actor) {
 manager(actor)
 need(!actor.isAgent, 'Human access required for listing reviews', 403)
 requireAction(actor, 'listing:read')
}

function channel(value: unknown): ListingChannel {
 const match = listingChannels.find(channel => channel === value)
 need(match, 'Choose Airbnb, Vrbo or Booking.com')
 return match
}

function sourceQueries(db: D1Database, propertyId: string) {
 return [
  db.prepare('SELECT id,name,version FROM cb_properties WHERE id=?').bind(propertyId),
  db.prepare("SELECT data FROM cb_records WHERE kind='propertyProfiles' AND json_extract(data,'$.propertyId')=?").bind(propertyId),
  db.prepare("SELECT json_extract(data,'$.description') AS description,json_extract(data,'$.revision') AS revision FROM cb_direct_homes WHERE property_id=?").bind(propertyId),
  db.prepare(`SELECT listing.value AS data,json_extract(site.data,'$.revision') AS revision FROM cb_booking_site site
   LEFT JOIN json_each(site.data,'$.listings') listing ON json_extract(listing.value,'$.propertyId')=?
   WHERE site.id='site'`).bind(propertyId),
  db.prepare('SELECT data FROM cb_records WHERE kind=? AND id=?').bind(kind, recordId(propertyId)),
 ]
}

type SourceRow = Record<string, unknown>

async function sources(results: D1Result<SourceRow>[]) {
 const [propertyRow, profileRow, directRow, siteRow, reviewRow] = results.map(result => result.results[0])
 need(propertyRow, 'Home not found', 404)
 const home = { id: propertyRow.id as string, name: propertyRow.name as string }
 const profile: PropertyProfile | undefined = profileRow && JSON.parse(profileRow.data as string)
 const listing: WebsiteListing | undefined = siteRow?.data ? JSON.parse(siteRow.data as string) : undefined
 const review: ListingReview | undefined = reviewRow && JSON.parse(reviewRow.data as string)
 const content: ListingContent | undefined = profile && {
  name: home.name,
  description: listing?.description || String(directRow?.description ?? ''),
  photos: (listing?.photoIds ?? []).flatMap(id => profile.photos.filter(photo => photo.id === id)),
  amenities: profile.amenities,
  occupancy: profile.occupancyLimit,
  houseRules: profile.houseRules,
  listingIds: profile.listingIds,
  overrides: review?.overrides ?? {},
 }
 // Re-saving a source does not reauthorize an older download, even if its text or photos are restored.
 const versions = [propertyRow.version, profile?.revision, siteRow?.revision, listing?.description ? null : directRow?.revision, review?.overridesRevision]
 const baseline = content && await sha(JSON.stringify([versions, content]))
 return { home, content, review, baseline }
}

export function listingUpdate(content: ListingContent, channel: ListingChannel) {
 const { name, description, photos, amenities, occupancy, houseRules, listingIds, overrides } = content
 return { channel, listingId: listingIds[channel] || null, name, description: overrides[channel] ?? description, photos, amenities, occupancy, houseRules }
}

export async function listingPage(db: D1Database, actor: Actor, selected: string | null): Promise<ListingPage> {
 human(actor)
 await assertLive(db, actor)
 const homes = (await db.prepare('SELECT id,name FROM cb_properties ORDER BY name,id').all<{ id: string; name: string }>()).results.filter(home => permitsProperty(actor, home.id))
 const propertyId = selected || homes[0]?.id
 if (!propertyId) return { homes, revision: '', overrides: {}, stale: false, ready: false }
 requireProperty(actor, propertyId)
 const { home, content, review, baseline } = await sources(await db.batch<SourceRow>(sourceQueries(db, propertyId)))
 const preview = review?.preview
 const stale = !!preview && preview.baseline !== baseline
 await assertLive(db, actor)
 return { homes, home, revision: review?.revision ?? '', overrides: review?.overrides ?? {}, preview, stale, ready: !!content }
}

function save(c: Context, row: ListingReview, result: string) {
 row.revision = newId()
 c.queries.push(query('INSERT INTO cb_records(kind,id,revision,data) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,data=excluded.data', kind, row.id, row.revision, JSON.stringify(row)))
 c.entityId = row.id
 c.audit = [{ kind, id: row.id, propertyId: row.propertyId, revision: row.preview?.revision ?? row.revision, result }]
}

export async function listingCommand(db: D1Database, actor: Actor, name: string, input: Record<string, unknown>) {
 human(actor)
 requireAction(actor, name)
 return mutate(db, actor, name, async c => {
  const { id: propertyId } = property(c, input.propertyId)
  requireProperty(actor, propertyId)
  const { content, review, baseline } = await sources(await db.batch<SourceRow>(sourceQueries(db, propertyId)))
  const row = review ?? { id: recordId(propertyId), propertyId, revision: '', overrides: {} }
  if (name === 'listing.override') {
   exact(row, input.revision ?? '')
   const destination = channel(input.channel)
   need(typeof input.description === 'string' && input.description.trim().length <= 2000, 'Enter a channel description up to 2000 characters')
   const description = input.description.trim()
   if (description !== (row.overrides[destination] ?? '')) {
    if (description) row.overrides[destination] = description
    else delete row.overrides[destination]
    row.overridesRevision = newId()
    save(c, row, 'saved')
   }
   return { revision: row.revision }
  }
  need(name === 'listing.prepare' || name === 'listing.approve', 'Unknown listing review command', 404)
  need(content && baseline, 'Save the property profile before preparing a listing preview.', 409)
  if (name === 'listing.prepare') {
   if (row.preview?.baseline === baseline) return row.preview
   const revision = newId()
   row.preview = { id: row.id, revision, baseline, status: 'draft', content }
  } else {
   need(row.preview?.baseline === baseline, 'A listing source changed. Prepare a fresh preview and approve it.', 409)
   row.preview.id = row.id
   approve(c, 'listing', row.preview, input.revision)
  }
  save(c, row, row.preview.status)
  return row.preview
 })
}

async function listingFiles(db: D1Database, actor: Actor, propertyId: string, revision: string, photoId?: string) {
 human(actor)
 requireProperty(actor, propertyId)
 await assertLive(db, actor)
 // Read the shared content, approval and selected bytes from the same D1 snapshot.
 const files = db.prepare(`SELECT p.id,p.mime_type AS mimeType,hex(p.bytes) AS bytesHex FROM cb_photos p
  JOIN cb_records profile ON profile.id=p.turnover_id AND profile.kind='propertyProfiles'
  JOIN cb_booking_site site ON site.id='site'
  JOIN json_each(site.data,'$.listings') listing ON json_extract(listing.value,'$.propertyId')=?
  JOIN json_each(listing.value,'$.photoIds') selected ON selected.value=p.id
  WHERE json_extract(profile.data,'$.propertyId')=? AND (? IS NULL OR p.id=?)`).bind(propertyId, propertyId, photoId ?? null, photoId ?? null)
 const results = await db.batch<SourceRow>([...sourceQueries(db, propertyId), files])
 const { review, baseline } = await sources(results.slice(0, -1))
 const preview = review?.preview
 need(preview?.revision === revision, 'Listing preview not found', 404)
 need(preview.baseline === baseline, 'A listing source changed. Prepare a fresh preview and approve it.', 409)
 if (!photoId) need(preview.status === 'approved' && preview.approval, 'Approve this listing preview before downloading.', 409)
 const photos = photoId ? preview.content.photos.filter(photo => photo.id === photoId) : preview.content.photos
 if (photoId) need(photos.length, 'Photo not found', 404)
 const attachments = await Promise.all(photos.map(async photo => {
  const file = results.at(-1)!.results.find(row => row.id === photo.id)
  need(file && file.mimeType === photo.mimeType && typeof file.bytesHex === 'string' && file.bytesHex, 'Reviewed photo is unavailable. Check the booking website gallery.', 409)
  const bytes = Uint8Array.from(file.bytesHex.match(/../g)!, pair => parseInt(pair, 16))
  need(await sha(bytes) === photo.sha256, 'Reviewed photo changed. Check the booking website gallery.', 409)
  return { ...photo, bytes }
 }))
 await assertLive(db, actor)
 return { preview, attachments }
}

export async function listingPhoto(db: D1Database, actor: Actor, propertyId: string, revision: string, photoId: string) {
 const { attachments } = await listingFiles(db, actor, propertyId, revision, photoId)
 return attachments[0]
}

export async function listingDownload(db: D1Database, actor: Actor, propertyId: string, revision: string, target: string) {
 const destination = channel(target)
 const { preview, attachments } = await listingFiles(db, actor, propertyId, revision)
 const photos = attachments.map(({ bytes, ...photo }) => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return { ...photo, base64: btoa(binary) }
 })
 return { ...listingUpdate(preview.content, destination), photos }
}
