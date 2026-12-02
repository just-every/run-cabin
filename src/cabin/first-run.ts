// Cabin's first-run hook: the rentals and house rules an installing agent gave
// `rer setup` (src/first-run.json "content", written from the answers file's
// "company") open the direct booking directory at /book with each listing, its
// nightly rate, amenities and house rules. @runeditrun/rer/modules/first-run
// runs it once per distinct content before the Worker serves, never in a demo,
// and never over properties, direct homes or website settings the owner already
// created. Errors are not swallowed.
import type { Bindings } from '../auth.server'
import branding from '../branding.json'
import { defaultPropertyTimeZone } from './clock'
import { configure } from './direct/rules'
import { DEFAULT_CHECKLIST } from './homes'
import { integer, need, newId, sha, text, type HomeSettings, type Property } from './model'
import type { PropertyProfile } from './properties/profile'
import type { ManagementTerms } from './properties/terms'
import type { BookingSite } from './website/store'

interface Offer {
  name: string
  price?: number
  cleaning?: number
  description?: string
  address?: string
  maxGuests?: number
  minNights?: number
  maxNights?: number
  amenities?: string[]
  houseRules?: string | string[]
}

export interface FirstRunContent {
  name?: string
  about?: string
  timeZone?: string
  email?: string
  phone?: string
  address?: string
  website?: string
  offers?: Offer[]
  houseRules?: string | string[]
}

const DEFAULT_HOUSE_RULES = 'Check-in at 4:00 pm, check-out at 10:00 am. No smoking and no parties. Quiet hours are 10:00 pm to 8:00 am.'
const DEFAULT_NIGHTLY_CENTS = 17_500

function readRules(value: unknown, fallback?: string): string {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback
    throw new Error('First-run house rules are required')
  }
  if (typeof value === 'string') return text(value, 'house rules', 5000)
  if (Array.isArray(value) && value.length > 0 && value.every(item => typeof item === 'string')) {
    return text(value.map(item => item.trim()).filter(Boolean).join('\n'), 'house rules', 5000)
  }
  throw new Error('First-run house rules must be text or a list of lines')
}

function readAmenities(value: unknown): string[] {
  if (value === undefined || value === null) return []
  need(Array.isArray(value) && value.length <= 50, 'First-run amenities must be a list of at most 50 items')
  const items = value.map(item => text(item, 'amenity', 120))
  need(new Set(items.map(item => item.toLowerCase())).size === items.length, 'First-run amenities must be unique')
  return items
}

function uniqueSlug(name: string, used: Set<string>): string {
  let base = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 72)
  if (!base || base === 'stay') base = 'home'
  let candidate = base, n = 2
  while (used.has(candidate)) candidate = `${base.slice(0, 68)}-${n++}`
  used.add(candidate)
  return candidate
}

function publicWebsiteOrigin(website: string | undefined): string[] {
  if (!website) return []
  try {
    const url = new URL(website)
    if (url.protocol === 'https:' && !url.username && !url.password && !/^(localhost|.*\.localhost|.*\.local|\[.*\]|[\d.]+)$/.test(url.hostname)) {
      return [url.origin]
    }
  } catch { /* ignore non-URL website */ }
  return []
}

async function hasExistingPortfolio(db: D1Database): Promise<boolean> {
  const existing = await db.batch<{ has: number }>([
    db.prepare('SELECT 1 AS has FROM cb_properties LIMIT 1'),
    db.prepare('SELECT 1 AS has FROM cb_direct_homes LIMIT 1'),
    db.prepare('SELECT 1 AS has FROM cb_booking_site LIMIT 1'),
  ])
  return existing.some(result => result.results.length > 0)
}

export async function applyFirstRun(env: Bindings, given: Record<string, unknown>) {
  const db = env.DB
  if (await hasExistingPortfolio(db)) return

  const meta = await db.prepare('SELECT version FROM cb_meta WHERE id=1').first<{ version: number }>()
  if (!meta) throw new Error('Cabin workspace metadata is missing')

  const content = given as FirstRunContent
  need(Array.isArray(content.offers) && content.offers.length > 0 && content.offers.length <= 50, 'First-run listings require at least one offer')

  const siteName = (typeof content.name === 'string' && content.name.trim() ? text(content.name, 'site name', 120) : branding.name) || 'Cabin'
  const timeZone = content.timeZone === undefined ? defaultPropertyTimeZone : text(content.timeZone, 'time zone', 60)
  new Intl.DateTimeFormat('en-US', { timeZone })

  const rawEmail = (typeof content.email === 'string' && content.email.trim()) || (typeof env.OWNER_EMAIL === 'string' && env.OWNER_EMAIL.trim()) || ''
  const ownerEmail = text(rawEmail, 'owner email', 254).toLowerCase()
  need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail), 'First-run requires a valid contact or owner email')

  const defaultRules = readRules(content.houseRules, DEFAULT_HOUSE_RULES)
  const about = typeof content.about === 'string' && content.about.trim() ? text(content.about, 'site introduction', 2000) : ''
  const companyAddress = typeof content.address === 'string' && content.address.trim() ? text(content.address, 'address', 300) : ''
  const intro = about || (companyAddress ? `${siteName} — ${companyAddress}.` : 'Choose a home and check live dates and prices with your host.')
  const color = /^#[\da-f]{6}$/i.test(branding.primaryColor) ? branding.primaryColor : '#0f3d2e'
  const now = new Date().toISOString()

  const seenNames = new Set<string>()
  const usedSlugs = new Set<string>()
  const propertyStatements: D1PreparedStatement[] = []
  const recordStatements: D1PreparedStatement[] = []
  const directStatements: D1PreparedStatement[] = []
  const siteListings: BookingSite['listings'] = []

  for (const offer of content.offers) {
    need(Boolean(offer) && typeof offer === 'object' && !Array.isArray(offer), 'Each first-run listing must be an object')
    const name = text(offer.name, 'listing name', 160)
    need(!seenNames.has(name.toLowerCase()), 'First-run listing names must be unique')
    seenNames.add(name.toLowerCase())

    const propId = 'first-run-' + (await sha('property:' + name.toLowerCase())).slice(0, 24)
    const slug = uniqueSlug(name, usedSlugs)
    const address = (typeof offer.address === 'string' && offer.address.trim() ? text(offer.address, 'home address', 300) : companyAddress) || siteName
    const rules = readRules(offer.houseRules, defaultRules)
    const amenities = readAmenities(offer.amenities)
    const maxGuests = offer.maxGuests !== undefined ? integer(Number(offer.maxGuests), 'maxGuests', 1, 100) : 4
    const includedGuests = Math.min(2, maxGuests)
    const minNights = offer.minNights !== undefined ? integer(Number(offer.minNights), 'minNights', 1, 365) : 2
    const maxNights = offer.maxNights !== undefined ? integer(Number(offer.maxNights), 'maxNights', minNights, 365) : Math.max(28, minNights)

    let nightlyCents = DEFAULT_NIGHTLY_CENTS
    if (offer.price !== undefined) {
      need(typeof offer.price === 'number' && Number.isFinite(offer.price) && offer.price >= 0, 'First-run nightly price must be a non-negative number')
      nightlyCents = offer.price > 0 ? Math.round(offer.price * 100) : DEFAULT_NIGHTLY_CENTS
    }
    let cleaningCents = 0
    if (offer.cleaning !== undefined) {
      need(typeof offer.cleaning === 'number' && Number.isFinite(offer.cleaning) && offer.cleaning >= 0, 'First-run cleaning fee must be a non-negative number')
      cleaningCents = Math.round(offer.cleaning * 100)
    }

    const description = (typeof offer.description === 'string' && offer.description.trim()
      ? text(offer.description, 'property description', 3000)
      : about || `${name}${address && address !== siteName ? ` in ${address}` : ''}.`).slice(0, 3000)
    const agreement = `Rental agreement for ${name}.\n\n${rules}\n\nThe guest is responsible for damage beyond normal wear.`

    const property: Property = { id: propId, revision: 1, name, ownerName: siteName, ownerEmail, commissionBps: 0 }
    const terms: ManagementTerms = {
      id: `${propId}:initial`, revision: newId(), propertyId: propId, effectiveFrom: '0001-01-01',
      ownerName: siteName, ownerEmail, commissionBps: 0,
      terms: 'Commission on gross rent. Other costs require separate approval.',
      recordedAt: now, recordedBy: 'installer',
    }
    const settings: HomeSettings = {
      id: propId, revision: newId(), propertyId: propId, address, timeZone,
      checkInTime: '16:00', checkOutTime: '10:00', cleanerId: null, maintenanceId: null,
      checklist: DEFAULT_CHECKLIST, photosRequired: 1, lockDeviceId: null,
    }
    const profile: PropertyProfile = {
      id: 'first-run-profile-' + propId.slice('first-run-'.length), revision: newId(), propertyId: propId,
      buildingName: '', unitName: '', occupancyLimit: maxGuests, amenities, houseRules: rules,
      emergencyName: '', emergencyPhone: '', listingIds: { airbnb: '', vrbo: '', 'booking.com': '' }, photos: [],
    }
    const directHome = configure({
      enabled: true, slug, description, nightlyCents, cleaningCents,
      extraGuestCents: 0, includedGuests, maxGuests, minNights, maxNights,
      minGapNights: 0, depositCents: 0, releaseHours: 48,
      taxLabel: '', taxBps: 0, countyTaxLabel: '', countyTaxBps: 0,
      agreement, requireIdentity: false,
    }, propId)

    propertyStatements.push(db.prepare('INSERT INTO cb_properties(id,name,owner_name,owner_email,commission_bps,version) VALUES(?,?,?,?,?,?)').bind(property.id, property.name, property.ownerName, property.ownerEmail, property.commissionBps, property.revision))
    recordStatements.push(
      db.prepare('INSERT INTO cb_records(kind,id,revision,data) VALUES(?,?,?,?)').bind('managementTerms', terms.id, terms.revision, JSON.stringify(terms)),
      db.prepare('INSERT INTO cb_records(kind,id,revision,data) VALUES(?,?,?,?)').bind('homeSettings', settings.id, settings.revision, JSON.stringify(settings)),
      db.prepare('INSERT INTO cb_records(kind,id,revision,data) VALUES(?,?,?,?)').bind('propertyProfiles', profile.id, profile.revision, JSON.stringify(profile)),
    )
    directStatements.push(db.prepare('INSERT INTO cb_direct_homes(property_id,slug,data) VALUES(?,?,?)').bind(propId, directHome.slug, JSON.stringify(directHome)))
    siteListings.push({ propertyId: propId, photoIds: [], guide: '', description: description.slice(0, 300) })
  }

  const site: BookingSite = {
    embedOrigins: publicWebsiteOrigin(content.website),
    revision: newId(), name: siteName, intro, color,
    origin: '', domainVerified: false, domainChallenge: '',
    seoDescription: intro.slice(0, 300), analytics: false, privacy: '',
    pages: [{ slug: 'house-rules', title: 'House rules', body: defaultRules, description: `House rules for ${siteName}.` }],
    listings: siteListings,
  }
  const eventId = 'first-run-' + (await sha('event:' + JSON.stringify(content))).slice(0, 24)
  const statements = [
    db.prepare('INSERT INTO cb_guard(ok) SELECT CASE WHEN (SELECT version FROM cb_meta WHERE id=1)=? AND NOT EXISTS(SELECT 1 FROM cb_properties) AND NOT EXISTS(SELECT 1 FROM cb_direct_homes) AND NOT EXISTS(SELECT 1 FROM cb_booking_site) THEN 1 ELSE 0 END').bind(meta.version),
    ...propertyStatements,
    ...recordStatements,
    ...directStatements,
    db.prepare("INSERT INTO cb_booking_site(id,data) VALUES('site',?)").bind(JSON.stringify(site)),
    db.prepare("INSERT INTO cb_events(id,actor_id,actor_role,action,entity_id,at) VALUES(?,'installer','installer','first_run.applied','booking-site',?)").bind(eventId, now),
    db.prepare('UPDATE cb_meta SET version=version+1 WHERE id=1'),
    db.prepare('DELETE FROM cb_guard'),
  ]

  try {
    await db.batch(statements)
  } catch (error) {
    if (/constraint|CHECK|UNIQUE/i.test(String(error)) && await hasExistingPortfolio(db)) return
    throw error
  }
}
